// runner.js - runs a compiled program in its page: gives it its places on the
// page, connects the nim- attributes, shows its output. Both the page loader
// (with the compiler) and built pages (without) use it.

import { createRuntime } from './runtime.js';
import { eventOf } from './templates.js';
import { MemFiles } from './wasi.js';

export const announce = (name, detail) => document.dispatchEvent(new CustomEvent(`bindweb:${name}`, { detail }));
const byName = (s) => (/^[\w-]+$/.test(s) ? document.getElementById(s) : document.querySelector(s));

// Styles for what `display` puts into the page.
let styled = false;
export function pageStyles() {
  if (styled) return; styled = true;
  const s = new CSSStyleSheet();
  s.replaceSync('.bw-shown{margin:.35em 0}.bw-table{border-collapse:collapse;font-variant-numeric:tabular-nums}.bw-table th,.bw-table td{padding:.35em .8em;border-bottom:1px solid color-mix(in srgb,currentColor 18%,transparent);text-align:left}.bw-table th{font-weight:600}');
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, s];
}

/** What an `import()` gives back when a module only has a default export. */
const plain = (m) => (m.default && Object.keys(m).length === 1 ? m.default : m);

export class Runner {
  /**
   * @param {{scripts: {el?: Element, target?: string|Element, terminal?: boolean|Element}[], config?: object,
   *   apps?: Element[], handlers?: {codes: string[], types: string[]}, data?: Map<string, Uint8Array>}} options
   */
  constructor({ scripts, config = {}, apps = [], handlers = null, data = new Map(), env = '' }) {
    Object.assign(this, { scripts, config, apps, handlers, data, env });
    this.current = scripts.length - 1;
  }

  async start(wasm) {
    const { scripts, config } = this;
    const modules = {};
    await Promise.all(Object.entries(config.js_modules ?? {}).map(async ([url, name]) => {
      try { modules[name] = await import(new URL(url, document.baseURI).href); } catch (e) { throw new Error(`The JavaScript module ${url} could not be loaded (${e.message}).`); }
    }));
    this.runtime = createRuntime({
      files: this.files = new MemFiles(this.data),
      read: () => window.prompt(''),
      onOutput: (text, kind) => this.print(text, kind),
      onError: (e) => this.failed(e),
      context: {
        enter: (i) => { this.current = i < 0 ? scripts.length - 1 : i; this.started = i < 0; },
        place: () => this.place(),
        app: (i) => { const el = this.apps[i]; el.replaceChildren(); el.inert = false; return el; },
        handler: (id, fn) => { (this.run ??= [])[id] = fn; },
        module: (name) => { if (!(name in modules)) throw new Error(`There is no JavaScript module "${name}" in the page's settings (js_modules).`); return plain(modules[name]); },
        load: (url) => import(new URL(url, document.baseURI).href).then(plain),
        ask: (prompt) => this.terminal(true).ask(prompt),
      },
    });
    const { ok } = await this.runtime.start(wasm);
    if (ok) this.connect();
    return ok;
  }

  /** nim-click and friends: one listener per kind of event, also for elements that come later. */
  connect() {
    const { api } = this.runtime;
    const codes = new Map((this.handlers?.codes ?? []).map((c, i) => [c.trim(), i]));
    const { isKey, delegate } = api.vals[5];
    const inLive = (el) => this.apps.some((a) => a !== el && a.contains(el));     // live parts have their own
    for (const kind of this.handlers?.types ?? []) {
      const onWindow = kind.startsWith('window:'), type = onWindow ? kind.slice(7) : kind;
      // The attributes of an element that are about this event.
      const mine = (el) => [...el.attributes].filter(({ name, value }) => {
        if (!name.startsWith(`nim-${type}`) && !name.startsWith(`nim-on-${type}`)) return false;
        const ev = eventOf(name);
        return ev && ev.type === type && ev.window === onWindow && value.trim();
      });
      const run = (e, el) => {
        for (const { name, value } of mine(el)) {
          const ev = eventOf(name);
          if ((ev.self && e.target !== el) || (ev.keys.length && !ev.keys.some((k) => isKey(e, k)))) continue;
          const code = this.run?.[codes.get(value.trim())];
          if (!code) { console.error(`[bindweb] ${name}="${value}" came to the page after it was compiled, so it cannot run.`); continue; }
          if (ev.prevent) e.preventDefault();
          if (ev.once) el.removeAttribute(name);
          if (ev.stop) e.stopPropagation();
          code(e, el);
        }
      };
      if (onWindow) api.listen(window, type, (e) => { for (const el of document.querySelectorAll('*')) if (mine(el).length && !inLive(el)) run(e, el); });
      else delegate(type, (el) => !inLive(el) && mine(el).length > 0, run);
    }
  }

  stop() { this.runtime?.dispose(); }

  // ---- places on the page -------------------------------------------------------------
  get script() { return this.scripts[Math.max(0, this.current)]; }
  /** Where the current script shows things. */
  place(script = this.script) {
    if (script.place?.isConnected) return script.place;
    pageStyles();
    if (script.target) {
      const el = typeof script.target === 'string' ? byName(script.target) : script.target;
      if (!el) throw new Error(`The script's target "${script.target}" is not on the page.`);
      return (script.place = el);
    }
    const el = document.createElement('div');
    el.className = 'bw-output';
    if (script.el && document.body?.contains(script.el)) script.el.after(el); else (document.body ?? document.documentElement).append(el);
    return (script.place = el);
  }
  terminal(always = false) {
    // Events belong to no script: their output goes to the page's terminal, if there is one.
    const script = (this.started && this.scripts.find((s) => s.terminal)) || this.script;
    if (script.terminalEl) return script.terminalEl;
    if (!script.terminal && !always) return null;
    const el = document.createElement('bindweb-terminal');
    if (typeof script.terminal === 'object') return (script.terminalEl = script.terminal);
    this.place(script).append(el);
    return (script.terminalEl = el);
  }

  // ---- output and errors -----------------------------------------------------------------
  print(text, kind) {
    const terminal = this.terminal();
    if (terminal) { terminal.write(text, kind); return; }
    // The console wants whole lines.
    const all = ((this.waiting ??= {})[kind] ?? '') + text;
    const lines = all.split('\n');
    this.waiting[kind] = lines.pop();
    for (const l of lines) console[kind === 'stderr' ? 'error' : 'log'](l);
  }

  // ---- errors: built pages keep them to the console ------------------------------
  failed(err) {
    console.error(`[bindweb] ${err.message}`, ...(err.cause ? [err.cause] : []));
    announce('error', { title: err.message, program: this });
  }
}
