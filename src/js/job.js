// job.js - what the compiler needs for a page, and what its messages mean.
// Nothing here touches the page itself, so the page loader, the command line
// and the page builder all use it.

import { mergeConfig, parseConfig } from './config.js';
import { explainCompile } from './explain.js';
import { assemble, dedent, MAIN } from './program.js';
import { collect } from './sources.js';
import { collectHandlers, compileApps, findApps } from './templates.js';

const decode = (bytes) => new TextDecoder().decode(bytes);

/**
 * Sort the page's scripts into programs: all scripts with the same `env`
 * attribute belong together. `elements` and `settings` may be real elements or
 * those of html.js.
 * @returns {Promise<{programs: {env: string, scripts: object[], config: object, problem?: Error}[]}>}
 */
export async function readScripts({ elements, settings = [], base, get, label = null }) {
  let shared = {}, problem = null;
  const read = async (address) => decode(await get(new URL(address, base).href));
  for (const el of settings) {
    try {
      const text = el.getAttribute('src') ? await read(el.getAttribute('src')) : el.textContent;
      shared = mergeConfig(shared, parseConfig(text, 'the settings in <script type="nim-config">'));
    } catch (e) { problem ??= e; }
  }
  const programs = new Map();
  let n = 0;
  for (const el of elements) {
    n++;
    const src = el.getAttribute('src');
    const url = src ? new URL(src, base).href : null;
    const name = src ? src.split(/[?#]/)[0].replace(/^(?:\.?\/)+/, '') : '';
    const script = {
      el, url, base: url ?? base, code: src ? null : dedent(el.textContent),
      path: src && /^[\w./-]+\.nim$/.test(name) && !name.includes('..') ? `/app/${name}` : `/app/script${n}.nim`,
      label: src ? name : label ?? (elements.length > 1 ? `Script ${n} of the page` : 'The page\'s script'),
      target: el.getAttribute('target'), terminal: el.hasAttribute('terminal'),
    };
    const env = el.getAttribute('env') ?? '';
    if (!programs.has(env)) programs.set(env, { env, scripts: [], config: shared, problem });
    const program = programs.get(env);
    program.scripts.push(script);
    const own = el.getAttribute('config')?.trim();
    if (!own) continue;
    try {
      const inline = own[0] === '{';
      program.config = mergeConfig(program.config, parseConfig(inline ? own : await read(own), inline ? 'the script\'s config attribute' : own));
    } catch (e) { program.problem ??= e; }
  }
  return { programs: [...programs.values()] };
}

export class Job {
  /**
   * @param {{scripts: object[], config?: object, root?: object, apps?: object[], handlers?: {codes: string[], types: string[]}|null,
   *   html?: string, label?: string}} options
   *   root: the page's body, whose nim- attributes belong to this program;
   *   html: the text of the page, when it was read from a file; then messages know their line in it
   */
  constructor({ scripts, config = {}, root = null, apps = [], handlers = null, html = '', label = 'The page' }) {
    Object.assign(this, { scripts, config, root, apps, handlers, html, label });
    this.data = new Map();
  }

  /** Load everything the program needs and put it together. */
  async prepare({ get, base }) {
    const { config, scripts, root } = this;
    if (root) { this.apps = findApps(root); this.handlers = collectHandlers(root); }
    await Promise.all(scripts.map(async (s) => { if (s.url && s.code == null) s.code = decode(await get(s.url)); }));
    const got = await collect({ scripts, config, base, get, resolve: (p, b) => new URL(p, b).href });
    Object.assign(this, { data: got.data, from: got.from });
    const view = this.apps.length ? compileApps(this.apps) : { code: '', origins: [] };
    const { files, origin } = assemble({ scripts, handlers: this.handlers?.codes ?? [], view: view.code, files: got.nim });
    Object.assign(this, { view: view.origins, origin });
    /** What the compiler gets. */
    this.input = {
      files, mode: config.mode === 'release' ? 'release' : 'debug', stack: config.stack,
      flags: [...got.flags, ...(config.define ?? []).map((d) => `-d:${d}`), ...(config.flags ?? [])],
    };
    return this;
  }

  /** Name and text of a source line, for messages. */
  source(file, line, column = 0) {
    const script = this.scripts.find((s) => s.path === file || s.path.endsWith(`/${file}`));
    const files = this.input?.files ?? {};
    const text = script?.code ?? files[file] ?? files[`/app/${file}`];
    if (text == null || !line) return { place: '', frame: [] };
    const all = text.split('\n'), before = script?.firstLine ?? 0;
    const from = Math.max(1, line - 2), to = Math.min(all.length, line + 1);
    const frame = [];
    for (let n = from; n <= to; n++) if (n < to || all[n - 1].trim() || n === line) frame.push({ n: n + before, text: all[n - 1] ?? '', hit: n === line, from: n === line ? column : 0 });
    return { place: `${script?.label ?? file.replace(/^\/app\//, '')}, line ${line + before}`, frame };
  }

  /** "Something is missing" often points behind the end of the code: say the last line instead. */
  #lastLine(e) {
    const text = this.scripts.find((s) => s.path === e.file)?.code.split('\n');
    if (!text || e.line < 2) return;
    let line = Math.min(e.line, text.length);
    while (line > 1 && !text[line - 1].trim()) line--;
    if (line !== e.line) { e.line = line; e.column = 0; }
  }

  /** Where a part of the HTML is, when that is known. */
  htmlPlace(at) {
    if (at == null || !this.html) return null;
    const line = this.html.slice(0, at).split('\n').length, all = this.html.split('\n');
    const frame = [];
    for (let n = Math.max(1, line - 2); n <= Math.min(all.length, line + 1); n++) frame.push({ n, text: all[n - 1], hit: n === line, from: 0 });
    return { place: `${this.label}, line ${line}`, frame };
  }

  /** The compiler's answer in plain words. */
  explain(result) {
    const e = explainCompile(result.messages, result);
    this.#lastLine(e);
    let where = this.source(e.file ?? '', e.line, e.column);
    if (e.file === MAIN) {
      const o = this.origin(e.line);
      const viewAt = this.input.files[MAIN].split('\n').findIndex((l) => l.startsWith('live.bwApp('));
      const from = o ? { attribute: null, value: this.handlers.codes[o.handler] } : this.view[e.line - 1 - viewAt];
      if (from) where = this.htmlPlace(from.at) ?? { place: from.text ? `In {{ ${from.text} }}, inside <${from.tag}>` : from.attribute ? `In ${from.attribute}="${from.value}" on <${from.tag}>` : `In an event attribute of the page: "${from.value}"`, frame: [] };
    }
    if (result.failed === 'c') { e.title = 'The C compiler could not finish this program.'; e.hint = 'That is a gap in BindWeb, not a mistake in your code. The full message says where.'; }
    return { ...e, ...where, details: e.message };
  }
}
