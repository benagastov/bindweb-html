// service.js - Nim source files in, WebAssembly out. Works in a worker, in a
// page and in Node; it only needs the bytes of the toolchain.

import { NimCompiler } from './nim.js';
import { CCompiler } from './cc.js';
import { closest } from '../words.js';
import { unknownName } from '../explain.js';

const LIB = '/nim/lib';
const PATHS = ['/bindweb', '/lib', '/app', LIB, `${LIB}/pure`, `${LIB}/core`, `${LIB}/pure/collections`, `${LIB}/pure/concurrency`, `${LIB}/posix`, `${LIB}/impure`];
const FLAGS = [
  'c', '--hints:off', '--colors:off', '--os:linux', '--cpu:wasm32', '--mm:orc', '--threads:off',
  '-d:useMalloc', '-d:wasm', '-d:bindweb', '-d:nimUse64BitCTime', '--noLinking:on', '--compileOnly:on',
  `--lib:${LIB}`, ...PATHS.map((p) => `--path:${p}`), '-o:/app/app.wasm',
];

/** Compiler switches for a kind of build. */
export function flagsFor({ mode = 'debug', extra = [] } = {}) {
  const kind = mode === 'debug' ? ['--stackTrace:on', '--lineTrace:on', '--excessiveStackTrace:off'] : ['-d:release'];
  return [...FLAGS, ...kind, ...extra];
}

/** The library modules a source file imports, the way they must be written. */
export function importsOf(source) {
  const found = new Set();
  // Only plain `import` and `from ... import` at the start of a line; anything
  // else is still found by the compiler, it just is not prepared in advance.
  const code = source.replace(/"""[\s\S]*?"""/g, '""').replace(/^\s*#.*$/gm, '');
  const add = (item) => {
    const name = item.replace(/\s+(as|except)\b[\s\S]*$/, '').trim();
    if (/^(std\/|bindweb\b)[\w/]*$/.test(name)) found.add(name);
  };
  for (const m of code.matchAll(/^import[ \t]+((?:[^\n]*(?:,[ \t]*(?:#[^\n]*)?\n[ \t]+|\[[^\]]*\]))*[^\n]*)/gm)) {
    const list = m[1].replace(/#[^\n]*/g, '').replace(/([\w/]+)\/\[([^\]]*)\]/g, (_, dir, names) => names.split(',').map((n) => `${dir}/${n.trim()}`).join(','));
    list.split(',').forEach(add);
  }
  for (const m of code.matchAll(/^from[ \t]+([\w/]+)[ \t]+import\b/gm)) add(m[1]);
  return [...found];
}

/**
 * The program without its custom sections: names of functions, which nobody
 * reads (Nim keeps its own for error messages), and which Firefox warns about.
 */
function slimWasm(wasm) {
  const parts = [wasm.subarray(0, 8)];
  for (let at = 8; at < wasm.length;) {
    const from = at, id = wasm[at++];
    let size = 0, shift = 0, b;
    do { b = wasm[at++]; size |= (b & 127) << shift; shift += 7; } while (b & 128);
    at += size;
    if (id !== 0) parts.push(wasm.subarray(from, at));
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// Modules worth naming when a word is missing, the likelier ones first.
const COMMON = ['strutils', 'sequtils', 'math', 'tables', 'strformat', 'sets', 'json', 'times', 'random', 'algorithm', 'options',
  'sugar', 'unicode', 'os', 'uri', 'base64', 'deques', 'heapqueue', 'parseutils', 'strscans', 'stats', 'enumerate', 'monotimes',
  'complex', 'rationals', 'bitops', 'parsecsv', 'parsecfg', 'xmltree', 'htmlgen', 'setutils', 'wordwrap', 'hashes', 'lists',
  'critbits', 'streams', 'pegs', 'typetraits', 'macros'];

export class Compiler {
  /**
   * @param {{nim: WebAssembly.Module, cc: WebAssembly.Module, sysroot: Map<string, Uint8Array>,
   *   library: Map<string, Uint8Array>, prologue: string, nimbase: string}} parts
   */
  constructor(parts) {
    this.library = parts.library;
    this.nim = new NimCompiler({ module: parts.nim, library: parts.library });
    this.cc = new CCompiler({ module: parts.cc, sysroot: parts.sysroot, prologue: parts.prologue, nimbase: parts.nimbase });
  }

  /** Standard modules that offer something called `name`. */
  modulesWith(name) {
    const word = name.replace(/[^\w]/g, '');
    if (!word) return [];
    const inexact = `${word[0]}${[...word.slice(1)].map((c) => (/[a-z]/i.test(c) ? `_?[${c.toLowerCase()}${c.toUpperCase()}]` : c)).join('')}`;
    const re = new RegExp(`^[ \\t]*(?:(?:proc|func|template|macro|iterator|converter|const|let|var)[ \\t]+${inexact}\\*|[ \\t]*${inexact}\\*[ \\t]*(?:=|:|\\{|\\[))`, 'm');
    const text = (m) => { for (const dir of ['pure', 'pure/collections', 'std', 'core']) { const d = this.library.get(`${LIB}/${dir}/${m}.nim`); if (d) return new TextDecoder().decode(d); } return ''; };
    return COMMON.filter((m) => re.test(text(m)));
  }

  /** The name in BindWeb's own modules that looks most like `name`. */
  similar(name) {
    if (!this.names) {
      this.names = new Set();
      for (const [path, data] of this.library) {
        if (!/^\/bindweb\/bindweb\/(js|dom|events|tags|live|show|net|store|aio)\.nim$/.test(path)) continue;
        for (const m of new TextDecoder().decode(data).matchAll(/^(?:proc|func|template|macro|iterator|stringProperty|boolProperty)[ (]+`?(\w+)=?`?(?:\*|,)/gm)) this.names.add(m[1]);
      }
    }
    return closest(name, this.names);
  }

  /**
   * @param {{files: Record<string, string|Uint8Array>, mode?: 'debug'|'release', flags?: string[], stack?: number}} job
   * @returns {Promise<{ok: boolean, wasm: Uint8Array|null, messages: string[], failed?: 'nim'|'c', timing: object}>}
   */
  async compile({ files, mode = 'debug', flags = [], stack }) {
    const t0 = performance.now();
    const all = new Map(Object.entries(files));
    const imports = new Set();
    for (const [path, text] of all) if (path.endsWith('.nim') && typeof text === 'string') for (const name of importsOf(text)) imports.add(name);
    const nim = await this.nim.compile({ flags: flagsFor({ mode, extra: flags }), files: all, imports: [...imports] });
    const t1 = performance.now();
    if (!nim.ok) {
      const name = unknownName(nim.lines);
      return { ok: false, wasm: null, messages: nim.lines, modules: name ? this.modulesWith(name) : [], near: name ? this.similar(name) : null, failed: 'nim', timing: { nim: t1 - t0 } };
    }
    const c = this.cc.build(nim.units, { stack });
    const t2 = performance.now();
    const timing = { nim: t1 - t0, c: t2 - t1, compiled: c.compiled, reused: nim.reused };
    if (!c.ok) return { ok: false, wasm: null, messages: [...nim.lines, c.errors], failed: 'c', timing };
    return { ok: true, wasm: slimWasm(c.wasm), messages: nim.lines, timing };
  }
}
