// builder.js - turns a page with Nim scripts into a page that needs no
// compiler: the program as WebAssembly, a small runtime, and your HTML, which
// stays as it is apart from the script tags. Works in Node and in a browser.

import { gzip } from './compiler/archive.js';
import { fingerprint } from './hash.js';
import { elements, parseHtml, still } from './html.js';
import { Job, readScripts } from './job.js';
import { isLoader } from './loader.js';
import { mimeOf } from './mime.js';
import { escapeAttribute as quote, inScript } from './text.js';

/** A page that cannot be built. `report` says why, in the words of the error box. */
export class BuildError extends Error {
  constructor(report) { super(report.title); this.report = report; }
}

const isNim = (el) => el.localName === 'script' && /^(text\/)?nim$/.test(el.getAttribute('type') ?? '');
const isConfig = (el) => el.localName === 'script' && el.getAttribute('type') === 'nim-config';
/** Whether a page has something to build. */
export const hasNim = (html) => [...elements(parseHtml(html))].some(isNim);

const decoder = new TextDecoder();
export function base64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const isLocal = (address, base) => /^(file|https?):/.test(address) && new URL(address).origin === new URL(base).origin && !address.startsWith('data:');

/** A stylesheet with everything it loads from the same place inside it. */
async function wholeCss(css, base, get, depth = 0) {
  const swap = async (text, re, fn) => {
    const found = [...text.matchAll(re)], made = await Promise.all(found.map(fn));
    let out = '', at = 0;
    found.forEach((m, i) => { out += text.slice(at, m.index) + (made[i] ?? m[0]); at = m.index + m[0].length; });
    return out + text.slice(at);
  };
  css = await swap(css, /@import\s+(?:url\()?\s*["']?([^"')\s;]+)["']?\s*\)?\s*;/g, async (m) => {
    const address = new URL(m[1], base).href;
    const bytes = depth < 5 && isLocal(address, base) ? await get(address, { optional: true }) : null;
    return bytes && wholeCss(decoder.decode(bytes), address, get, depth + 1);
  });
  return swap(css, /url\(\s*["']?([^"')]+)["']?\s*\)/g, async (m) => {
    const address = new URL(m[1], base).href;
    const bytes = isLocal(address, base) && !m[1].startsWith('#') ? await get(address, { optional: true }) : null;
    return bytes && `url("data:${mimeOf(address)};base64,${base64(bytes)}")`;
  });
}

/**
 * @param {{html: string, url: string, label?: string, single?: boolean, mode?: 'release'|'debug', runtimeUrl?: string,
 *   get: (url: string, options?: {optional?: boolean}) => Promise<Uint8Array|null>,
 *   compile: (input: object) => Promise<object>, runtime: (withTerminal: boolean) => Promise<string>,
 *   optimize?: (wasm: Uint8Array) => Uint8Array|Promise<Uint8Array>}} page
 *   url: the address of the page (file: or http:); runtimeUrl: where the built page finds bindweb-app.js
 * @returns {Promise<{html: string, files: Map<string, Uint8Array>, terminal: boolean, uses: string[], remote: string[], programs: {wasm: number}[]}>}
 *   files: new files beside the page; uses: addresses of existing files it still loads; remote: other servers it needs
 */
export async function buildPage({ html, url, label = 'the page', single = false, mode = 'release', runtimeUrl = 'bindweb-app.js', get, compile, runtime, optimize = null }) {
  const doc = parseHtml(html);
  const all = [...elements(doc)];
  const nim = all.filter(isNim), settings = all.filter(isConfig);
  if (!nim.length) throw new BuildError({ title: `${label} has no <script type="nim">.`, hint: '', place: '', frame: [], details: '' });
  const lineOf = (at) => html.slice(0, at).split('\n').length;

  // ---- compile -----------------------------------------------------------------
  const { programs } = await readScripts({ elements: nim, settings, base: url, get, label });
  let apps = [], handlers = null;
  const files = new Map(), uses = new Set(), remote = new Set(), built = [];
  const pageName = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'index.html').replace(/\.\w+$/, '') || 'index';
  /** An address the way the page may write it. */
  const near = (address) => {
    const folder = new URL('./', url).href;
    if (!isLocal(address, url)) { remote.add(address); return address; }
    uses.add(address);
    if (address.startsWith(folder)) return address.slice(folder.length);
    const here = new URL(folder).pathname.split('/'), there = new URL(address).pathname.split('/');
    while (here.length > 1 && here[0] === there[0]) { here.shift(); there.shift(); }
    return '../'.repeat(here.length - 1) + there.join('/');
  };

  let terminal = false;
  for (const [id, program] of programs.entries()) {
    for (const s of program.scripts) if (!s.url) s.firstLine = lineOf(s.el.openEnd) - 1;
    const job = new Job({ ...program, config: { ...program.config, mode: program.config.mode ?? mode }, root: id ? null : doc, html, label });
    const fail = (e) => { throw new BuildError({ title: e.message, hint: '', details: '', place: '', frame: [], ...(job.htmlPlace(e.at) ?? {}) }); };
    if (program.problem) fail(program.problem);
    try { await job.prepare({ get, base: url }); } catch (e) { fail(e); }
    if (!id) ({ apps, handlers } = job);
    const result = await compile(job.input);
    if (!result.ok) throw new BuildError(job.explain(result));
    let { wasm } = result;
    if (optimize) wasm = await optimize(wasm);

    terminal ||= program.scripts.some((s) => s.terminal) || Object.values(job.input.files).some((t) => typeof t === 'string' && /\bask\b/.test(t));
    const pack = async (bytes) => ({ data: base64(await gzip(bytes)) });
    const info = { id, main: id === 0, wasm: null };
    if (single) info.wasm = await pack(wasm);
    else { const name = `${pageName}${programs.length > 1 ? `-${id + 1}` : ''}.${fingerprint(wasm).slice(0, 8)}.wasm`; files.set(name, wasm); info.wasm = { url: encodeURIComponent(name) }; }
    if (!id && handlers.codes.length) info.handlers = handlers;
    const modules = Object.entries(program.config.js_modules ?? {});
    if (modules.length) {
      info.config = { js_modules: {} };
      for (const [from, name] of modules) {
        const address = new URL(from, url).href;
        const bytes = single && isLocal(address, url) ? await get(address) : null;
        info.config.js_modules[bytes ? `data:text/javascript;base64,${base64(bytes)}` : near(address)] = name;
      }
    }
    if (job.data.size) {
      info.files = {};
      for (const [path, bytes] of job.data) info.files[path] = single ? await pack(bytes) : { url: near(job.from.get(path)) };
    }
    built.push({ info, scripts: program.scripts, wasm: wasm.length, timing: result.timing });
  }

  // ---- write the page ----------------------------------------------------------------
  const edits = [];                       // [from, to, new text], none inside another
  const placeholder = (el) => {
    const p = built.find((b) => b.scripts.some((s) => s.el === el));
    const keep = ['id', 'class', 'target', 'terminal'].filter((n) => el.hasAttribute(n)).map((n) => (el.getAttribute(n) ? ` ${n}="${quote(el.getAttribute(n))}"` : ` ${n}`)).join('');
    const program = p.scripts[0].el === el ? `<script type="bindweb-program">${JSON.stringify(p.info).replace(/</g, '\\u003c')}</script>\n` : '';
    return `${program}<script type="bindweb-script" data-program="${p.info.id}"${keep}></script>`;
  };
  const inApp = (el) => apps.find((a) => el.start > a.start && el.end <= a.end);
  for (const app of apps) {
    if (!app.hasAttribute('inert')) edits.push([app.start + 1 + app.localName.length, app.start + 1 + app.localName.length, ' inert']);    // until the program runs
    edits.push([app.openEnd, app.closeStart, still(app)]);
  }
  const later = new Map();
  for (const el of nim) {
    const app = inApp(el);
    if (app) later.set(app, [...(later.get(app) ?? []), placeholder(el)]); else edits.push([el.start, el.end, placeholder(el)]);
  }
  for (const [app, list] of later) edits.push([app.end, app.end, `\n${list.join('\n')}`]);
  for (const el of settings) if (!inApp(el)) edits.push([el.start, el.end, '']);

  const loaders = all.filter((el) => el.localName === 'script' && isLoader(el.getAttribute('src') ?? ''));
  const code = single ? `<script>${inScript(await runtime(terminal))}</script>` : `<script src="${quote(runtimeUrl)}" defer></script>`;
  loaders.forEach((el, i) => edits.push([el.start, el.end, i ? '' : code]));
  if (!loaders.length) { const last = nim[nim.length - 1], app = inApp(last); edits.push([(app ?? last).end, (app ?? last).end, `\n${code}`]); }

  if (single) await embed();
  edits.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let out = '', at = 0;
  for (const [from, to, text] of edits) { if (from < at) continue; out += html.slice(at, from) + text; at = to; }
  out += html.slice(at);
  return { html: out, files, terminal, uses: [...uses], remote: [...remote], programs: built.map(({ wasm, timing }) => ({ wasm, timing })) };

  /** One file: styles, scripts and pictures from the same place go into the page. */
  async function embed() {
    for (const el of all) {
      const name = el.localName, attr = name === 'link' ? 'href' : 'src';
      const link = el.getAttribute(attr);
      if (!link || loaders.includes(el) || isNim(el) || isConfig(el) || inApp(el) || /^(data:|#|blob:)/.test(link)) continue;
      if (!['link', 'script', 'img', 'source', 'audio', 'video', 'track', 'input'].includes(name)) continue;
      const address = new URL(link, url).href;
      if (!isLocal(address, url)) { remote.add(address); continue; }
      const bytes = await get(address, { optional: true });
      if (!bytes) continue;
      const rel = (el.getAttribute('rel') ?? '').toLowerCase();
      if (name === 'link' && rel === 'stylesheet') {
        const media = el.getAttribute('media');
        edits.push([el.start, el.end, `<style${media ? ` media="${quote(media)}"` : ''}>${(await wholeCss(decoder.decode(bytes), address, get)).replace(/<\/style/gi, '<\\/style')}</style>`]);
      } else if (name === 'script') {
        const type = el.getAttribute('type');
        edits.push([el.start, el.end, `<script${type ? ` type="${quote(type)}"` : ''}>${inScript(decoder.decode(bytes))}</script>`]);
      } else if (name !== 'link' || /icon|manifest/.test(rel)) {
        const tag = html.slice(el.start, el.openEnd);
        const from = tag.search(new RegExp(`\\s${attr}\\s*=`, 'i'));
        const old = new RegExp(`(\\s${attr}\\s*=\\s*)("[^"]*"|'[^']*'|[^\\s>]+)`, 'i').exec(tag);
        if (from >= 0 && old) edits.push([el.start + old.index + old[1].length, el.start + old.index + old[0].length, `"data:${mimeOf(address)};base64,${base64(bytes)}"`]);
      }
    }
  }
}
