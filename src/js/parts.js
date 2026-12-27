// parts.js - what BindWeb itself shows on a page: the error box, the note while
// a page starts, and the terminal. Each part is a custom element with its own
// shadow root.

import css from '../css/ui.css';

let sheet = null;
/** Give an element a shadow root with BindWeb's styles. */
export function styled(el) {
  const root = el.shadowRoot ?? el.attachShadow({ mode: 'open' });
  if (!sheet) { sheet = new CSSStyleSheet(); sheet.replaceSync(css); }
  root.adoptedStyleSheets = [sheet];
  return root;
}
export function make(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el) el[k] = v; else el.setAttribute(k, v);
  }
  el.append(...children.filter((c) => c != null && c !== ''));
  return el;
}
/** Text with `code` in it, as nodes. */
export const withCode = (text) => text.split(/(`[^`]*`)/).map((t) => (t[0] === '`' && t.length > 1 ? make('code', {}, t.slice(1, -1)) : t));

// ---- errors -----------------------------------------------------------------------
class ErrorBox extends HTMLElement {
  /** @param {{title: string, hint?: string, place?: string, frame?: {n: number, text: string, hit: boolean, from?: number}[], details?: string}} e */
  show(e) {
    this.count = (this.count ?? 0) + 1;
    const root = styled(this);
    const frame = e.frame?.length ? make('div', { class: 'frame' }, ...e.frame.map((l) => {
      const row = make('div', { class: l.hit ? 'hit' : '' }, make('b', {}, String(l.n)));
      if (l.hit && l.from > 0 && l.from <= l.text.length) {
        const word = /^(?:"[^"]*"?|\w+|.)/.exec(l.text.slice(l.from - 1))?.[0] ?? '';
        row.append(l.text.slice(0, l.from - 1), make('mark', {}, word), l.text.slice(l.from - 1 + word.length));
      } else row.append(l.text || ' ');
      return row;
    })) : null;
    root.replaceChildren(make('section', { class: 'error', role: 'alert' },
      make('header', {}, make('h2', {}, ...withCode(e.title)), make('button', { title: 'Close', 'aria-label': 'Close', onclick: () => this.remove() }, '×')),
      e.hint ? make('p', {}, ...withCode(e.hint)) : null,
      e.place ? make('p', { class: 'where' }, e.place) : null,
      frame,
      e.details ? make('details', {}, make('summary', {}, 'Full message'), make('pre', {}, e.details)) : make('p')));
  }
}

// ---- while a page starts ---------------------------------------------------------------
class StartNote extends HTMLElement {
  update({ stage, loaded, total }) {
    const root = styled(this);
    if (!root.firstChild) {
      this.text = make('span'); this.fill = make('i'); this.bar = make('div', { class: 'bar' }, this.fill);
      root.append(make('div', { class: 'note', role: 'status' }, this.text, this.bar));
    }
    const mb = (n) => (n / 1048576).toFixed(1);
    this.bar.classList.toggle('busy', stage !== 'download');
    this.fill.style.width = stage === 'download' ? `${Math.round((100 * loaded) / total)}%` : '';
    this.text.textContent = stage === 'download' ? `Getting the Nim compiler: ${mb(loaded)} of ${mb(total)} MB (once)`
      : stage === 'start' ? 'Starting the Nim compiler' : 'Compiling this page';
  }
}

// ---- terminal --------------------------------------------------------------------------------
const COLOURS = ['#1c2128', '#c2362b', '#2c7a3f', '#9a6a00', '#1d5fa8', '#8a3c9c', '#0b6e7a', '#8a9399'];
class Terminal extends HTMLElement {
  connectedCallback() { this.prepare(); }
  prepare() {
    if (this.box) return;
    const root = styled(this);
    this.pre = make('pre', { 'aria-live': 'polite' });
    this.box = make('div', { class: 'terminal' }, this.pre);
    root.append(this.box);
    this.style.setProperty('display', 'block');
    this.look = {};
  }
  /** Add output. Understands the usual codes for colour, bold and clearing. */
  write(text, kind = 'stdout') {
    this.prepare();
    const end = this.box.scrollHeight - this.box.scrollTop - this.box.clientHeight < 40;
    for (const part of text.split(/(\x1b\[[\d;?]*[A-Za-z])/)) {
      const m = /^\x1b\[([\d;?]*)([A-Za-z])$/.exec(part);
      if (!m) { if (part) this.pre.append(this.#styledText(part, kind)); continue; }
      if (m[2] === 'J') this.pre.replaceChildren();
      if (m[2] === 'm') for (const n of (m[1] || '0').split(';').map(Number)) {
        if (n === 0) this.look = {}; else if (n === 1) this.look.fontWeight = '700'; else if (n === 3) this.look.fontStyle = 'italic'; else if (n === 4) this.look.textDecoration = 'underline';
        else if (n >= 30 && n <= 37) this.look.color = COLOURS[n - 30]; else if (n >= 90 && n <= 97) this.look.color = COLOURS[n - 90]; else if (n === 39) delete this.look.color; else if (n === 22) delete this.look.fontWeight;
      }
    }
    if (this.pre.childNodes.length > 5000) for (let i = 0; i < 1000; i++) this.pre.firstChild.remove();
    if (end) this.box.scrollTop = this.box.scrollHeight;
  }
  #styledText(text, kind) {
    if (kind === 'stdout' && !Object.keys(this.look).length) return document.createTextNode(text);
    const span = make('span', { class: kind === 'stderr' ? 'stderr' : '' }, text);
    Object.assign(span.style, this.look);
    return span;
  }
  clear() { this.prepare(); this.pre.replaceChildren(); }
  /** Ask for a line of text. */
  ask(prompt = '') {
    this.prepare();
    return new Promise((ok) => {
      const input = make('input', { autocapitalize: 'off', autocomplete: 'off', spellcheck: false, 'aria-label': prompt || 'Your answer' });
      const form = make('form', { onsubmit: (e) => { e.preventDefault(); form.remove(); this.write(`${prompt}${input.value}\n`); ok(input.value); } }, make('span', {}, prompt), input);
      this.box.append(form);
      this.box.scrollTop = this.box.scrollHeight;
      input.focus({ preventScroll: true });
    });
  }
}

for (const [name, kind] of [['bindweb-error', ErrorBox], ['bindweb-note', StartNote], ['bindweb-terminal', Terminal]]) {
  if (!customElements.get(name)) customElements.define(name, kind);
}
