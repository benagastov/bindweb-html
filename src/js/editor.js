// editor.js - <bindweb-editor>: code that visitors can change and run.
//
//   <script type="nim-editor"> ... </script>            Nim; output comes below
//   <bindweb-editor><pre> ... </pre></bindweb-editor>   the same as an element
//
// The text may also be a page, HTML with Nim in it (then it starts with "<").
// That runs in a frame of its own, which borrows this page's compiler.

import { colour, isPage } from './highlight.js';
import { isLoader } from './loader.js';
import { make, styled } from './parts.js';
import { dedent } from './program.js';
import { escapeAttribute as escape, inScript } from './text.js';

const STEP = '  ';
const opens = /(?:[:=([{]|\b(?:var|let|const|type|do|of|object|tuple|enum))\s*(?:#.*)?$/;       // the next line goes further in

let text = null;
const loaderText = (base) => (text ??= fetch(`${base}bindweb.js`).then((r) => r.text()));

/** Runs a page's code in a frame and answers the frame's questions for a compiler. */
class Preview {
  constructor(bindweb, { onError = () => {}, sandbox = null, grow = true } = {}) {
    Object.assign(this, { bindweb, onError, grow });
    // The name tells bindweb.js inside to use this page's compiler. It only counts when it is there from the start.
    this.frame = make('iframe', { title: 'Result', class: 'preview', name: 'bindweb-preview' });
    if (sandbox) { this.frame.setAttribute('sandbox', sandbox); this.strange = !/allow-same-origin/.test(sandbox); }
    this.frame.style.cssText = `display:block;width:100%;border:0;background:transparent;${grow ? '' : 'height:100%'}`;
    this.answer = async (e) => {
      if (e.source !== this.frame.contentWindow || !e.data?.bindweb) return;
      const { bindweb: what, job, id } = e.data;
      const reply = (message) => this.frame.contentWindow?.postMessage({ bindweb: 'answer', id, ...message }, '*');
      if (what === 'compile') { try { reply({ result: await this.bindweb.page.compile(job) }); } catch (err) { reply({ error: err.message }); } }
      if (what === 'error') this.onError(e.data.report);
      if (what === 'ready') this.onReady?.();
      if (what === 'size' && this.grow) this.frame.style.height = `${Math.min(900, Math.ceil(e.data.height))}px`;
    };
    window.addEventListener('message', this.answer);
  }
  /** The page, with what every page of this kind needs in front. */
  async show(code) {
    const whole = /<html[\s>]|<!doctype/i.test(code);
    // A frame with an origin of its own may not be allowed to load the script, so it gets the text.
    const loader = this.strange ? `<script>${inScript(await loaderText(this.bindweb.base))}</script>` : `<script src="${escape(this.bindweb.base)}bindweb.js"></script>`;
    // The page's own loader, wherever it points, is replaced by the one of this page.
    let found = false;
    const own = code.replace(/<script\b[^>]*\bsrc\s*=\s*["']([^"']*)["'][^>]*>\s*<\/script>/gi, (tag, src) => { if (!isLoader(src)) return tag; const first = !found; found = true; return first ? loader : ''; });
    const head = `<base href="${escape(document.baseURI)}">${found ? '' : loader}`;
    const look = whole ? '' : '<style>:root{color-scheme:light dark}body{margin:0;padding:.8rem .9rem;font:1rem/1.5 system-ui,sans-serif}input,button,select,textarea{font:inherit}</style>';
    this.frame.srcdoc = whole
      ? own.replace(/(<head[^>]*>)|(<html[^>]*>)|(<!doctype[^>]*>)/i, (m) => `${m}${head}`)
      : `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">${head}${look}</head><body>${own}</body></html>`;
  }
  stop() { window.removeEventListener('message', this.answer); this.frame.remove(); }
}

class Editor extends HTMLElement {
  connectedCallback() {
    if (this.box) return;
    // The element's own text is the code, also when the parser is not done with it yet.
    if (document.readyState === 'loading' && !this.nextSibling && !this.given) { document.addEventListener('DOMContentLoaded', () => this.connectedCallback(), { once: true }); return; }
    const source = this.querySelector('pre, textarea, template');
    this.original = (this.given ?? dedent((source?.value ?? source?.content?.textContent ?? source?.textContent ?? this.textContent).replace(/^\n/, ''))).replace(/\n$/, '');
    this.replaceChildren();
    this.draw();
    const src = this.getAttribute('src');
    if (src) this.load(src); else this.value = this.kept() ?? this.original;
    if (this.hasAttribute('run')) queueMicrotask(() => this.run());       // bindweb.js itself is not quite there yet
  }
  disconnectedCallback() { this.halt(); }

  get bindweb() { return globalThis.bindweb; }
  get name() { return this.getAttribute('name') ?? ''; }
  get value() { return this.area?.value ?? ''; }
  set value(text) { this.area.value = text; this.paint(); }

  // Edits stay for the next visit when the element says `keep`.
  get key() { return `bindweb-editor:${this.getAttribute('keep') || this.name || location.pathname}`; }
  kept() { try { return this.hasAttribute('keep') ? localStorage.getItem(this.key) : null; } catch { return null; } }

  async load(src) {
    try {
      const r = await fetch(new URL(src, document.baseURI));
      if (!r.ok) throw new Error(`the server answered ${r.status}`);
      this.original = (await r.text()).replace(/\r\n?/g, '\n');
      this.value = this.kept() ?? this.original;
    } catch (e) { this.message(`${src} could not be loaded: ${e.message}`); }
  }

  draw() {
    const root = styled(this);
    this.area = make('textarea', { spellcheck: false, autocapitalize: 'off', autocomplete: 'off', wrap: 'off', 'aria-label': this.name ? `Code of ${this.name}` : 'Code' });
    this.area.setAttribute('autocorrect', 'off');
    this.area.readOnly = this.hasAttribute('readonly');
    this.shown = make('pre', { 'aria-hidden': 'true' });
    this.lines = make('pre', { class: 'lines', 'aria-hidden': 'true' });
    this.button = make('button', { class: 'run', type: 'button', title: 'Ctrl+Enter', onclick: () => this.run() }, 'Run');
    this.back = make('button', { type: 'button', hidden: true, onclick: () => { this.value = this.original; this.changed(); this.area.focus(); } }, 'Reset');
    this.label = make('span', { class: 'name' }, this.name);
    this.wait = make('div', { class: 'busy-line', hidden: true }, make('i'));
    this.box = make('div', { class: 'editor' },
      make('div', { class: 'bar-top' }, this.label, make('slot', { name: 'buttons' }), this.back, this.button),
      make('div', { class: 'code' }, this.lines, make('div', { class: 'area' }, this.shown, this.area)),
      this.wait, make('slot', { name: 'out' }));
    root.append(this.box);
    this.area.addEventListener('input', () => { this.paint(); this.changed(); });
    this.area.addEventListener('keydown', (e) => this.type(e));
    this.area.addEventListener('blur', () => { this.free = false; });
  }
  paint() {
    const code = this.area.value, count = code.split('\n').length;
    this.shown.innerHTML = `${colour(code)}\n`;
    if (this.count !== count) { this.count = count; this.lines.textContent = Array.from({ length: count }, (_, i) => i + 1).join('\n'); }
    this.back.hidden = code === this.original || this.area.readOnly;
  }
  changed() {
    this.mark(0);
    if (this.hasAttribute('keep')) try { if (this.value === this.original) localStorage.removeItem(this.key); else localStorage.setItem(this.key, this.value); } catch { /* not kept */ }
    this.dispatchEvent(new CustomEvent('change'));
  }
  /** Show which line has the mistake. */
  mark(line) {
    this.markEl?.remove(); this.markEl = null;
    if (!line) return;
    const code = this.value.split('\n');
    if (line > code.length) return;
    this.markEl = make('div', { class: 'bad-line' });
    this.markEl.style.top = `calc(12px + ${line - 1} * 1lh)`;
    this.shown.parentNode.prepend(this.markEl);
  }

  // ---- typing ------------------------------------------------------------------
  /** Replace the selection the way typing does, so that undo works. */
  insert(text) { if (!document.execCommand('insertText', false, text)) { this.area.setRangeText(text, this.area.selectionStart, this.area.selectionEnd, 'end'); this.area.dispatchEvent(new Event('input')); } }
  type(e) {
    const a = this.area, { value: v, selectionStart: from, selectionEnd: to } = a;
    if (a.readOnly && !(e.key === 'Enter' && (e.ctrlKey || e.metaKey))) return;
    const start = v.lastIndexOf('\n', from - 1) + 1, before = v.slice(start, from), many = v.slice(from, to).includes('\n');
    const lines = (change) => {              // change every selected line
      const end = v.indexOf('\n', Math.max(from, to - 1)), stop = end < 0 ? v.length : end;
      const old = v.slice(start, stop), now = change(old.split('\n')).join('\n');
      if (now === old) return;
      a.setSelectionRange(start, stop); this.insert(now);
      if (from === to) a.setSelectionRange(Math.max(start, from + now.length - old.length), Math.max(start, from + now.length - old.length)); else a.setSelectionRange(start, start + now.length);
    };
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); this.run(); return; }
    if (e.key === 'Escape') { this.free = true; return; }           // then Tab leaves the editor
    if (e.key === 'Tab' && !this.free && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      if (e.shiftKey) lines((l) => l.map((x) => x.replace(/^ {1,2}/, '')));
      else if (many) lines((l) => l.map((x) => (x ? STEP + x : x)));
      else this.insert(' '.repeat(STEP.length - (before.length % STEP.length)));
    } else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      const page = isPage(v);
      this.insert(`\n${/^\s*/.exec(before)[0]}${!page && opens.test(before) ? STEP : ''}`);
      a.blur(); a.focus();                   // brings the cursor into view
    } else if (e.key === 'Backspace' && from === to && before && !before.trim() && before.length % 2 === 0) {
      e.preventDefault(); a.setSelectionRange(from - 2, from); this.insert('');
      if (a.selectionStart === from - 2 && a.selectionEnd === from) { a.setRangeText('', from - 2, from, 'end'); a.dispatchEvent(new Event('input')); }
    } else if (e.key === '/' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      lines((l) => (l.every((x) => !x.trim() || /^\s*#/.test(x)) ? l.map((x) => x.replace(/^(\s*)# ?/, '$1')) : l.map((x) => (x.trim() ? x.replace(/^(\s*)/, '$1# ') : x))));
    } else if (e.key.length === 1) this.free = false;
  }

  // ---- running -------------------------------------------------------------------
  halt() { this.program?.stop(); this.program = null; this.preview?.stop(); this.preview = null; }
  busy(on) { this.wait.hidden = !on; this.button.disabled = on; }
  message(text) { this.output().append(make('p', {}, text)); }
  /** The place for results: outside of the shadow root, so that the program finds its elements. */
  output() {
    if (!this.out?.isConnected) { this.out = make('div', { slot: 'out', class: 'bw-editor-output' }); this.append(this.out); }
    return this.out;
  }
  async run() {
    if (this.button.disabled) return null;
    this.halt(); this.mark(0);
    const out = this.output(), code = this.value;
    out.replaceChildren();
    this.busy(true);
    this.dispatchEvent(new CustomEvent('run'));
    if (isPage(code)) {
      const preview = this.preview = new Preview(this.bindweb, { sandbox: this.getAttribute('sandbox'), grow: !this.hasAttribute('side'), onError: (r) => { this.busy(false); this.find(r); } });
      out.classList.add('bw-page');
      out.append(preview.frame);
      await new Promise((ok) => { preview.onReady = ok; preview.show(code); setTimeout(ok, 60000); });
      this.busy(false);
      return null;
    }
    out.classList.remove('bw-page');
    const place = make('div', { class: 'bw-output' }), errors = make('div');
    out.append(place, errors);
    const program = this.program = await this.bindweb.run(code, { target: place, terminal: true, errors, name: /^[A-Za-z]\w*\.nim$/.test(this.name) ? this.name.slice(0, -4) : 'main' });
    this.busy(false);
    if (program !== this.program) { program.stop(); return null; }
    if (program.report) this.find(program.report);
    return program;
  }
  /** Mark the line of a mistake. */
  find(report) {
    const hit = report?.frame?.find((l) => l.hit);
    if (!hit) return;
    const all = this.value.split('\n');
    this.mark(isPage(this.value) ? all.findIndex((l) => l.trim() && l.trim() === hit.text.trim()) + 1 : hit.n);
  }
}

export function defineEditor() { if (!customElements.get('bindweb-editor')) customElements.define('bindweb-editor', Editor); }

/** <script type="nim-editor"> becomes an editor in the same place. */
export function replaceScripts() {
  for (const el of document.querySelectorAll('script[type="nim-editor"]')) {
    const editor = document.createElement('bindweb-editor');
    for (const { name, value } of el.attributes) if (name !== 'type') editor.setAttribute(name, value);
    editor.given = dedent(el.textContent.replace(/^\s*\n/, ''));
    // In a page without <body>, the browser puts scripts into the head, where nothing shows.
    if (document.head?.contains(el)) { el.remove(); document.body.append(editor); } else el.replaceWith(editor);
  }
}
