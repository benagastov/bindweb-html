// page.js - starts the Nim scripts of a page.
//
//   <script type="nim"> ... </script>      code in the page
//   <script type="nim" src="main.nim">     code in a file
//   <script type="nim-config"> ... </script>  settings for all of them
//   <script type="nim-editor"> ... </script>  code that visitors can change, see editor.js
//
// All scripts belong to one program and share their names, unless they carry
// different `env` attributes. The compiled program is kept in this browser, so
// the compiler is only needed after a change.

import * as cache from './cache.js';
import { addScript, Client, ParentClient } from './client.js';
import { defineEditor, replaceScripts } from './editor.js';
import { explainRun } from './explain.js';
import { fingerprint } from './hash.js';
import { Job, readScripts } from './job.js';
import './parts.js';
import { dedent } from './program.js';
import { announce, Runner } from './runner.js';
import { collectHandlers, findApps, forgotten, skeleton, TemplateError } from './templates.js';

const SCRIPTS = 'script[type="nim"], script[type="text/nim"]';

// Live parts are covered until the page is complete, so that nobody sees {{ }}.
const cover = new CSSStyleSheet();
cover.replaceSync('[nim-app]{visibility:hidden}');
function uncover(apps) {
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== cover);
  // Safari keeps a <select> hidden for good that is added while this change is
  // still on its way. Asking for the style settles it.
  for (const app of apps) getComputedStyle(app).visibility;            // eslint-disable-line no-unused-expressions
}
/** A copy of the live parts, to make the program from. The page itself shows what is fixed in them. */
function takeTemplates(apps) {
  const quiet = document.implementation.createHTMLDocument('');        // where pictures do not load
  const copies = apps.map((app) => quiet.importNode(app, true));
  apps.forEach(skeleton);
  return copies;
}

/** A program of the page, from its source: compiles, runs, explains errors. */
export class Program extends Runner {
  constructor(page, { templates = null, ...options }) {
    super(options);
    this.page = page;
    this.job = new Job({ ...options, apps: templates ?? takeTemplates(this.apps) });
  }

  async prepare() {
    await this.job.prepare({ get: (url, o) => this.page.get(url, o), base: document.baseURI });
    this.data = this.job.data;
  }

  async compile() {
    const r = await this.page.compile(this.job.input);
    if (!r.ok) { this.showError(this.job.explain(r)); return null; }
    for (const m of r.messages) console.info(`[nim] ${m}`);
    this.timing = r.timing;
    return r.wasm;
  }

  failed(err) {
    const e = err.kind === 'crash' || err.kind === 'exit'
      ? { ...explainRun(err.message), title: err.message, trace: [] } : explainRun(err.message);
    // Only the page's own files say something to its author.
    e.trace = (e.trace ?? []).filter((t) => this.job.source(t.file, t.line).frame.length);
    const last = e.trace[e.trace.length - 1];
    e.file = last?.file ?? null; e.line = last?.line ?? 0;
    if (err.kind === 'crash' && /unreachable|out of bounds|signature|divide by zero/.test(err.message)) e.hint = 'Memory was used in a wrong way, for example an empty `ref` or a pointer.';
    const where = e.file ? this.job.source(e.file, e.line) : { place: '', frame: [] };
    const trace = e.trace?.length ? `${e.message}\n\n${e.trace.map((t) => `${t.file}, line ${t.line}, ${/^(script\d+|bindweb_page)$/.test(t.name) ? 'in the script' : /^:anonymous$/.test(t.name) ? 'in a block' : `in ${t.name}`}`).join('\n')}` : e.message;
    this.showError({ ...e, ...where, details: trace, cause: err.cause });
  }

  showError(e) {
    this.report = { title: e.title, hint: e.hint, place: e.place, frame: e.frame, details: e.details };
    console.error(`[bindweb] ${e.title}${e.hint ? ` ${e.hint}` : ''}${e.place ? `\n  ${e.place}` : ''}\n${e.details}`, ...(e.cause ? [e.cause] : []));
    announce('error', { ...e, program: this });
    if (this.config.errors === 'console') return;
    let el = this.errorEl;
    if (!el?.isConnected) {
      el = this.errorEl = document.createElement('bindweb-error');
      const s = this.script;
      if (s?.errors) s.errors.append(el);
      else if (s?.el && document.body?.contains(s.el)) (s.place && !s.target ? s.place : s.el).after(el);
      else (document.body ?? document.documentElement).prepend(el);
    }
    el.show(e);
  }
}

export class Page {
  constructor(base) {
    this.base = base;
    this.programs = [];
    this.preview = window.name === 'bindweb-preview' && window.parent !== window;
    this.client = new (this.preview ? ParentClient : Client)({ base, onProgress: (p) => this.progress(p) });
    if (this.preview) this.#reportToEditor();
    this.ready = new Promise((ok) => { this.done = ok; });
    if (document.readyState === 'loading') document.adoptedStyleSheets = [...document.adoptedStyleSheets, cover];
  }

  async get(url, { optional = false } = {}) {
    if (/^file:/.test(url)) {
      if (optional) return null;
      throw new Error(`A page opened from a file cannot read other files (${url.split('/').pop()}). Put the code inside the page, or start a small web server in this folder: python3 -m http.server`);
    }
    let r;
    try { r = await fetch(url); } catch (e) { if (optional) return null; throw new Error(`${url} could not be loaded (${e.message}).`); }
    // Some servers answer a missing file with their start page.
    if (r.ok && /\.nim$/.test(new URL(url).pathname) && /text\/html/.test(r.headers.get('content-type') ?? '')) r = { ok: false, status: 404 };
    if (!r.ok) { if (optional) return null; throw new Error(`${url} could not be loaded: the server answered ${r.status}.`); }
    return new Uint8Array(await r.arrayBuffer());
  }

  /**
   * Only compile some Nim code, for example to check it.
   * @param {string} code
   * @param {{name?: string, config?: object}} options
   * @returns {Promise<{ok: boolean, wasm: Uint8Array|null, report: object|null}>} report: what is wrong, in the words of the error box
   */
  async compileOnly(code, { name = 'main', config = {} } = {}) {
    const job = new Job({ scripts: [{ url: null, base: document.baseURI, code: dedent(code), path: `/app/${name}.nim`, label: `${name}.nim` }], config });
    try {
      await job.prepare({ get: (url, o) => this.get(url, o), base: document.baseURI });
      const r = await this.compile(job.input);
      return { ok: r.ok, wasm: r.wasm ?? null, report: r.ok ? null : job.explain(r) };
    } catch (e) { return { ok: false, wasm: null, report: { title: e.message, hint: '', place: '', frame: [], details: '' } }; }
  }

  /** Compile, or take the program from this browser's store when nothing changed. */
  async compile(input) {
    if (this.preview) return this.client.compile(input);
    const key = fingerprint(JSON.stringify([__BUILD__, input]));
    const kept = await cache.load(key);
    if (kept) return { ok: true, wasm: kept, messages: [] };
    const r = await this.client.compile(input);
    if (r.ok) cache.save(key, r.wasm);
    return r;
  }

  /** Inside an editor's preview: say how large the page is, and what went wrong. */
  #reportToEditor() {
    this.quiet = true;
    const { client } = this;
    document.addEventListener('bindweb:error', ({ detail: { title, hint, place, frame } }) => client.tell({ bindweb: 'error', report: { title, hint, place, frame } }));
    document.addEventListener('bindweb:ready', () => client.tell({ bindweb: 'ready' }));
    document.addEventListener('DOMContentLoaded', () => {
      new ResizeObserver(() => client.tell({ bindweb: 'size', height: document.documentElement.getBoundingClientRect().height })).observe(document.documentElement);
      if (!document.querySelector(SCRIPTS)) client.tell({ bindweb: 'ready' });
    });
  }

  // A note at the bottom while the page waits, but not for the blink of an eye.
  progress(p) {
    announce('progress', p);
    if (p.stage === 'done') { clearTimeout(this.noteTimer); this.noteTimer = null; this.note?.remove(); this.note = null; return; }
    if (this.quiet) return;
    this.state = p;
    if (this.note) this.note.update(p);
    else this.noteTimer ??= setTimeout(() => { this.note = document.createElement('bindweb-note'); (document.body ?? document.documentElement).append(this.note); this.note.update(this.state); }, 350);
  }

  /** Find and start everything the page has. */
  async start() {
    replaceScripts();
    const elements = [...document.querySelectorAll(SCRIPTS)].filter((el) => !el.bindweb);
    const html = document.body ?? document.documentElement;
    let view = {}, mistake = null;
    if (elements.length) {
      try { const apps = findApps(html); view = { apps, handlers: collectHandlers(html), templates: takeTemplates(apps) }; } catch (e) { mistake = e; }
    }
    uncover(view.apps ?? []);
    if (!elements.length) { this.done([]); return; }
    for (const el of elements) el.bindweb = true;
    const { programs } = await readScripts({
      elements, settings: document.querySelectorAll('script[type="nim-config"]'), base: document.baseURI, get: (url, o) => this.get(url, o),
    });
    const started = programs.map(({ problem, ...options }, i) => {
      // The page's HTML belongs to the first program.
      const program = new Program(this, i ? options : { ...options, ...view });
      this.programs.push(program);
      return this.launch(program, problem ?? (i ? null : mistake));
    });
    const all = await Promise.all(started);
    const lost = all.every(Boolean) && forgotten(html);
    if (lost) this.programs[0].showError({ title: `\`${lost}\` is only a text here.`, hint: 'It shows a value inside a live part of the page. Put `nim-app` on an element around it: `<main nim-app>`.', place: '', frame: [], details: '' });
    document.documentElement.dataset.bindweb = all.every(Boolean) ? 'ready' : 'error';
    announce('ready', { ok: all.every(Boolean) });
    this.done(this.programs);
  }

  /** Compile and run one program. Every problem ends in the error box. */
  async launch(program, problem = null) {
    try {
      if (problem) throw problem;
      await program.prepare();
      const wasm = await program.compile();
      return wasm ? await program.start(wasm) : false;
    } catch (e) {
      this.progress({ stage: 'done' });
      const expected = e instanceof TemplateError;
      if (!expected) program.current = 0;
      program.showError({ title: e.message, hint: '', details: '', cause: expected ? undefined : e });
      return false;
    }
  }

  /**
   * Compile and run Nim code from JavaScript.
   * @param {string} code
   * @param {{target?: string|Element, terminal?: boolean|Element, config?: object, name?: string}} options
   */
  async run(code, options = {}) {
    const script = {
      el: null, url: null, base: document.baseURI, code: dedent(code), path: `/app/${options.name ?? 'main'}.nim`, label: options.label ?? `${options.name ?? 'main'}.nim`,
      target: options.target, terminal: options.terminal, errors: options.errors,
    };
    const program = new Program(this, { scripts: [...(options.before ?? []), script], config: options.config ?? {}, apps: options.apps ?? [], handlers: options.handlers ?? null });
    program.ok = await this.launch(program);
    return program;
  }
}

/** Start the page when its HTML is complete. */
export function startPage(base) {
  const page = new Page(base);
  defineEditor();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => page.start());
  else page.start();
  return {
    version: __VERSION__, id: __BUILD__, base, page,
    /** Resolves when the page's scripts have started. */
    ready: page.ready,
    run: (code, options) => page.run(code, options),
    /** Only compile Nim code: { ok, wasm, report }. */
    compile: (code, options) => page.compileOnly(code, options),
    /** Turn a page (its HTML) into one file that needs no compiler. */
    build: async (html, options = {}) => {
      if (!globalThis.bindwebBuild) await addScript(`${base}bindweb-build.js`);
      return globalThis.bindwebBuild(page, html, options);
    },
    clearCache: cache.clear,
  };
}
