// runtime.js - runs a compiled Nim program in the page.
//
// The program is a WebAssembly module with two groups of imports:
//   env.bw_*   the bridge to JavaScript (src/nim/bindweb/js.nim)
//   wasi_*     a small operating system: output, clock, random, files (wasi.js)
//
// The bridge knows nothing about single web APIs. Nim can read a property, set
// one, call a function and create an object, on any JavaScript value. Objects
// stay on this side in a table; Nim holds their number (a "handle") and gives
// it back when its last copy is gone.

import { createWasi, ProcExit } from './wasi.js';
import { helpers } from './dom.js';

// How a value is written into wasm memory: struct JsArg { int32 kind, a; float64 n }.
const UNDEF = 0, NULL = 1, BOOL = 2, INT = 3, FLOAT = 4, STR = 5, HANDLE = 6, FN = 7, BYTES = 8, ERR = 9;
// What Nim asks a call to give back.
const WANT_NOTHING = 0, WANT_BOOL = 2, WANT_NUMBER = 4, WANT_STR = 5, WANT_HANDLE = 6, WANT_BYTES = 8;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Fixed handles, the same numbers as in ffi.nim. */
const FIXED = [undefined, null, true, false];

export function createRuntime({ onOutput = () => {}, onError = null, files = null, read = null, context = {} } = {}) {
  const vals = [...FIXED, globalThis];
  const refs = [1, 1, 1, 1, 1];
  const free = [];
  const first = 8;                       // 5..7 are kept for the runtime
  vals[5] = null; refs[5] = 1;           // helpers, set below
  vals[6] = context; refs[6] = 1;        // what the page told us about the scripts
  vals[7] = globalThis.document; refs[7] = 1;

  let exports = null, memory = null, u8 = null, dv = null, staticEnd = 0;
  let depth = 0, alive = true, stage = null;
  let wasi = null;
  const names = new Map();               // literal names, decoded once
  const cleanups = new Set();

  const view = () => {
    if (!u8 || u8.buffer !== memory.buffer) { u8 = new Uint8Array(memory.buffer); dv = new DataView(memory.buffer); }
    return dv;
  };

  // ---- handles --------------------------------------------------------------
  function put(v) {
    if (v === undefined) return 0;
    if (v === null) return 1;
    if (v === true) return 2;
    if (v === false) return 3;
    if (v === globalThis) return 4;
    const h = free.length ? free.pop() : Math.max(vals.length, first);
    vals[h] = v; refs[h] = 1;
    return h;
  }
  function drop(h) {
    if (h < first || !refs[h]) return;
    if (--refs[h] === 0) { vals[h] = undefined; free.push(h); }
  }
  function dup(h) { if (h >= first) refs[h]++; return h; }

  // ---- strings and values -----------------------------------------------------
  const text = (ptr, len) => { view(); return len ? decoder.decode(u8.subarray(ptr, ptr + len)) : ''; };
  // Names in the source are literals: their bytes never move or change.
  function name(ptr, len) {
    if (ptr >= staticEnd) return text(ptr, len);
    const key = ptr * 1024 + len;
    let s = names.get(key);
    if (s === undefined) { s = text(ptr, len); if (len < 1024) names.set(key, s); }
    return s;
  }

  function readArg(p) {
    const v = view();
    const a = v.getInt32(p + 4, true);
    switch (v.getInt32(p, true)) {
      case UNDEF: return undefined;
      case NULL: return null;
      case BOOL: return a !== 0;
      case INT: return a;
      case FLOAT: return v.getFloat64(p + 8, true);
      case STR: return text(a, v.getFloat64(p + 8, true));
      case HANDLE: return vals[a];
      case FN: return makeFunction(a);
      case BYTES: { const n = v.getFloat64(p + 8, true); return u8.slice(a, a + n); }
    }
    return undefined;
  }
  function readArgs(p, n) {
    const out = new Array(n);
    for (let i = 0; i < n; i++) out[i] = readArg(p + i * 16);
    return out;
  }
  function writeRet(p, kind, a, n = 0) {
    const v = view();
    v.setInt32(p, kind, true); v.setInt32(p + 4, a, true); v.setFloat64(p + 8, n, true);
  }
  function stageBytes(p, kind, bytes) { stage = bytes; writeRet(p, kind, 0, bytes.length); }
  function toBytes(v) {
    if (v == null) return new Uint8Array(0);
    if (v instanceof Uint8Array) return v;
    if (v instanceof ArrayBuffer) return new Uint8Array(v);
    if (ArrayBuffer.isView(v)) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    return encoder.encode(String(v));
  }
  function giveBack(p, want, v) {
    switch (want) {
      case WANT_NOTHING: writeRet(p, UNDEF, 0); break;
      case WANT_BOOL: writeRet(p, BOOL, v ? 1 : 0); break;
      case WANT_NUMBER: writeRet(p, FLOAT, 0, typeof v === 'bigint' ? Number(v) : v == null ? NaN : +v); break;
      case WANT_STR: stageBytes(p, STR, encoder.encode(v == null ? '' : typeof v === 'string' ? v : describe(v))); break;
      case WANT_BYTES: stageBytes(p, BYTES, toBytes(v)); break;
      default: writeRet(p, HANDLE, put(v));
    }
  }
  const fail = (p, e) => {
    // The program ending (exit) and errors of our own must pass through wasm.
    if (e instanceof ProcExit) throw e;
    writeRet(p, ERR, put(e === undefined ? new Error('undefined was thrown') : e));
  };

  // ---- callbacks: JavaScript functions that run a Nim closure ------------------
  const registry = typeof FinalizationRegistry === 'function'
    ? new FinalizationRegistry((id) => { if (alive && exports) exports.bw_free(id); }) : null;
  function makeFunction(id) {
    const fn = function (...args) { return enter(id, args, this); };
    registry?.register(fn, id);
    return fn;
  }
  /** Run closure `id` with a list of JavaScript values. */
  function enter(id, args) {
    if (!alive) return undefined;
    const h = put(args);
    depth++;
    try {
      const r = exports.bw_call(id, h, args.length);
      const v = vals[r];
      drop(r);
      return v;
    } catch (e) {
      crashed(e);
      return undefined;
    } finally {
      drop(h);
      if (--depth === 0) settle();
    }
  }
  // After every way into the program: bring live views up to date, once per turn.
  let settling = false;
  function settle() {
    if (settling || !alive || !exports.bw_refresh) return;
    settling = true;
    queueMicrotask(() => {
      settling = false;
      if (!alive) return;
      depth++;
      try { exports.bw_refresh(); } catch (e) { crashed(e); } finally { depth--; }
    });
  }

  // What the program printed as its last words, for programs that end themselves.
  let lastWords = '', told = false;
  function ended(code) {
    if (code === 0) return;
    dispose();
    const words = lastWords.trim();
    if (!told) report(/^(Traceback|Error)/m.test(words) ? { kind: 'nim', message: words } : { kind: 'exit', message: words.split('\n').pop() || `The program ended itself with the code ${code}.` });
  }
  function crashed(e) {
    if (e instanceof ProcExit) { ended(e.code); return; }
    dispose();
    const trap = e instanceof WebAssembly.RuntimeError;
    const deep = e instanceof RangeError && /call stack|too much recursion/i.test(e.message);
    report({
      kind: 'crash',
      message: deep ? 'The program called itself too deeply (stack overflow).'
        : trap ? `The program crashed: ${e.message}.` : String(e?.message ?? e),
      cause: e,
    });
  }
  function report(err) {
    told = true;
    if (onError) onError(err); else console.error(`[bindweb] ${err.message}`, err.cause ?? '');
  }

  // ---- the bridge ---------------------------------------------------------------
  // A JavaScript module can offer names and also a default (`export default`). The default is what
  // people mean when they call the module, and it is asked for names the module itself does not have.
  const isModule = (o) => typeof o === 'object' && o !== null && o[Symbol.toStringTag] === 'Module' && o.default != null;
  const whole = (o) => (isModule(o) ? o.default : o);
  const owner = (o, key) => (isModule(o) && !(key in o) && (Object(o.default)[key] !== undefined || key === 'new') ? o.default : o);
  const get = (o, p, n) => { if (!p) return o[n]; const key = name(p, n); return owner(o, key)[key]; };
  const whatIs = (o) => (o === undefined ? 'undefined' : o === null ? 'null' : typeof o);

  const env = {
    bw_drop: drop,
    bw_dup: dup,
    bw_get(o, p, n, ret, want) {
      try {
        const obj = vals[o];
        if (obj == null) throw new TypeError(`Cannot read "${p ? name(p, n) : n}" of ${whatIs(obj)}`);
        giveBack(ret, want, get(obj, p, n));
      } catch (e) { fail(ret, e); }
    },
    bw_set(o, p, n, val, ret) {
      try {
        const obj = vals[o];
        if (obj == null) throw new TypeError(`Cannot set "${p ? name(p, n) : n}" of ${whatIs(obj)}`);
        const v = readArg(val);
        if (p) obj[name(p, n)] = v; else obj[n] = v;
        writeRet(ret, UNDEF, 0);
      } catch (e) { fail(ret, e); }
    },
    // p = 0: call the value itself; n = 1 then means `new`.
    bw_invoke(o, p, n, args, argc, ret, want) {
      try {
        let obj = vals[o];
        const list = readArgs(args, argc);
        let r;
        if (p) {
          const key = name(p, n);
          obj = owner(obj, key);
          if (obj == null) throw new TypeError(`Cannot call "${key}" of ${whatIs(obj)}`);
          const f = obj[key];
          if (typeof f !== 'function') {
            if (key === 'new' && typeof obj === 'function') r = new obj(...list);
            else throw new TypeError(`"${key}" is not a function`);
          } else r = f.apply(obj, list);
        } else if (typeof (obj = whole(obj)) !== 'function') throw new TypeError(obj?.[Symbol.toStringTag] === 'Module' ? `This JavaScript module is not a function. It offers: ${Object.keys(obj).join(', ')}` : `${describe(obj)} is not a function`);
        else r = n ? new obj(...list) : obj(...list);
        giveBack(ret, want, r);
      } catch (e) { fail(ret, e); }
    },
    bw_convert(o, ret, want) { try { giveBack(ret, want, vals[o]); } catch (e) { fail(ret, e); } },
    bw_make(arg) { return put(readArg(arg)); },
    bw_take(ptr) { if (stage) { view(); u8.set(stage, ptr); stage = null; } },
    bw_type(h) {
      const v = vals[h];
      if (v === null) return 1;
      switch (typeof v) {
        case 'undefined': return 0;
        case 'boolean': return 2;
        case 'number': case 'bigint': return 3;
        case 'string': return 4;
        case 'function': return 6;
        default: return Array.isArray(v) ? 7 : 5;
      }
    },
    bw_same(a, b) { return vals[a] === vals[b] ? 1 : 0; },
    // When the promise settles, run closure id with (1, value) or (0, error).
    bw_then(h, id) {
      const done = (ok) => (v) => { enter(id, [ok, v]); if (alive) exports.bw_free(id); };
      Promise.resolve(vals[h]).then(done(true), done(false));
    },
    // The C library's calendar (toolchain-src/libc).
    bw_calendar(seconds, utc, p) {
      const d = new Date(seconds * 1000), get = (what) => d[`get${utc ? 'UTC' : ''}${what}`]();
      const year = get('FullYear');
      const offsetIn = (month) => new Date(year, month, 1).getTimezoneOffset();
      const v = view();
      [get('Seconds'), get('Minutes'), get('Hours'), get('Date'), get('Month'), year - 1900, get('Day'),
        Math.round((Date.UTC(year, get('Month'), get('Date')) - Date.UTC(year, 0, 1)) / 86400000),
        !utc && d.getTimezoneOffset() < Math.max(offsetIn(0), offsetIn(6)) ? 1 : 0].forEach((x, i) => v.setInt32(p + 4 * i, x, true));
    },
    bw_seconds(p, utc) {
      const v = view(), [s, m, h, day, month, year] = [0, 1, 2, 3, 4, 5].map((i) => v.getInt32(p + 4 * i, true));
      return (utc ? Date.UTC(year + 1900, month, day, h, m, s) : new Date(year + 1900, month, day, h, m, s).getTime()) / 1000;
    },
    bw_report(kind, p, n) {
      report({ kind: kind === 1 ? 'start' : 'handler', message: text(p, n) });
    },
  };

  const api = {
    env, vals, put, drop, enter, cleanups,
    get alive() { return alive; },
    listen(target, type, fn, options) {
      target.addEventListener(type, fn, options);
      cleanups.add(() => target.removeEventListener(type, fn, options));
    },
  };
  vals[5] = helpers(api);

  function dispose() {
    if (!alive) return;
    alive = false;
    for (const f of cleanups) { try { f(); } catch { /* already gone */ } }
    cleanups.clear();
  }

  /** Instantiate the module and run its main code. */
  async function start(source) {
    const module = source instanceof WebAssembly.Module ? source : await WebAssembly.compile(source);
    wasi = createWasi({ onOutput: (text, kind) => { if (kind === 'stderr') lastWords = (lastWords + text).slice(-20000); onOutput?.(text, kind); }, files, read });
    const imports = {};
    for (const { module: mod, name: fn, kind } of WebAssembly.Module.imports(module)) {
      if (kind !== 'function') continue;
      const group = (imports[mod] ??= {});
      group[fn] = env[fn] ?? wasi.imports[fn] ?? (mod.startsWith('wasi') ? () => 52 : () => {     // 52: not here
        throw new Error(`This program needs "${mod}.${fn}", which a web page does not have.`);
      });
    }
    const instance = await WebAssembly.instantiate(module, imports);
    if (!alive) return { ok: false };
    exports = instance.exports;
    memory = exports.memory;
    wasi.setMemory(memory);
    staticEnd = exports.bw_static_end ? exports.bw_static_end() : 0;
    api.exports = exports;
    let ok = true;
    depth++;
    try {
      exports._start();
    } catch (e) {
      ok = e instanceof ProcExit && e.code === 0;
      if (!ok) { wasi.flush(); crashed(e); }
    } finally { depth--; }
    wasi.flush();
    if (!ok) dispose(); else settle();
    return { ok };
  }

  return { start, dispose, api, get alive() { return alive; }, handles: () => vals.length - free.length - first };
}

/** Text for a JavaScript value, the way `$value` shows it in Nim. */
export function describe(v) {
  if (v instanceof Error) return `${v.name}: ${v.message}`;
  if (typeof v === 'object' && v !== null) {
    if (typeof v.toString === 'function' && v.toString !== Object.prototype.toString && !Array.isArray(v)) return String(v);
    try { const s = JSON.stringify(v); if (s !== undefined) return s; } catch { /* cycles */ }
    return Object.prototype.toString.call(v);
  }
  return String(v);
}
