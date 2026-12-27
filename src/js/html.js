// html.js - reads an HTML file outside of a browser, for the command line
// builder. The tree has the few properties that templates.js uses, and every
// node knows its place in the text, so the rest of the file can stay as it is.

import { escapeAttribute, escapeText } from './text.js';

const VOID = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const RAW = new Set(['script', 'style', 'textarea', 'title']);
// Opening one of these ends an open element of the listed kinds.
const ENDS = {
  li: ['li'], dt: ['dt', 'dd'], dd: ['dt', 'dd'], option: ['option'], optgroup: ['option', 'optgroup'],
  tr: ['td', 'th', 'tr'], td: ['td', 'th'], th: ['td', 'th'], tbody: ['td', 'th', 'tr', 'thead', 'tbody', 'tfoot'], thead: ['td', 'th', 'tr', 'thead', 'tbody'], tfoot: ['td', 'th', 'tr', 'thead', 'tbody'],
};
const BLOCKS = 'address article aside blockquote details dialog div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr main menu nav ol p pre section table ul'.split(' ');
for (const b of BLOCKS) (ENDS[b] ??= []).push('p');
const WALLS = new Set(['ul', 'ol', 'dl', 'table', 'select', 'button', 'template', 'svg', 'body', 'html', 'td', 'th', 'div', 'section', 'article', 'main', 'form', 'nav', 'header', 'footer', 'aside', 'details', 'dialog', 'fieldset']);

const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–', minus: '−', shy: '­',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', lsaquo: '‹', rsaquo: '›', times: '×', divide: '÷', plusmn: '±', middot: '·', bull: '•', deg: '°', micro: 'µ', para: '¶', sect: '§',
  euro: '€', yen: '¥', pound: '£', cent: '¢', frac12: '½', frac14: '¼', frac34: '¾', sup2: '²', sup3: '³', larr: '←', rarr: '→', uarr: '↑', darr: '↓', harr: '↔', infin: '∞', ne: '≠', le: '≤', ge: '≥', asymp: '≈',
  sum: '∑', radic: '√', pi: 'π', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', lambda: 'λ', mu: 'μ', sigma: 'σ', omega: 'ω', Omega: 'Ω', check: '✓', star: '☆', hearts: '♥', ensp: ' ', emsp: ' ', thinsp: ' ', zwj: '‍', zwnj: '‌',
  auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', aacute: 'á', ccedil: 'ç', ntilde: 'ñ', oacute: 'ó', iacute: 'í', uacute: 'ú',
};
export function decode(text) {
  return text.replace(/&(?:#(\d+)|#[xX]([\da-fA-F]+)|(\w+));/g, (all, dec, hex, name) => (dec ? String.fromCodePoint(+dec) : hex ? String.fromCodePoint(parseInt(hex, 16)) : NAMED[name] ?? all));
}

class Node {
  constructor(type, start, source) { this.nodeType = type; this.start = start; this.source = source; }
  get outerHTML() { return this.source.slice(this.start, this.end); }
  // The few things of the real DOM that the shared code uses.
  getAttribute(name) { return attribute(this, name); }
  hasAttribute(name) { return attribute(this, name) != null; }
  get textContent() { return this.nodeType === 3 ? this.data : (this.childNodes ?? []).map((n) => n.textContent).join(''); }
}

/** @returns {Node} a document node; elements have localName, attributes, childNodes, start, openEnd, closeStart, end */
export function parseHtml(source) {
  const root = new Node(9, 0, source);
  root.childNodes = []; root.localName = '#document'; root.attributes = []; root.end = source.length;
  const open = [root];
  const top = () => open[open.length - 1];
  const add = (n) => { n.parentNode = top(); top().childNodes.push(n); };
  const text = (from, to, raw = false) => {
    if (to <= from) return;
    const n = new Node(3, from, source); n.end = to; n.data = raw ? source.slice(from, to) : decode(source.slice(from, to)); add(n);
  };
  const close = (at, end) => { const n = open.pop(); n.closeStart = at; n.end = end; };
  const inSvg = () => open.some((n) => n.localName === 'svg' || n.localName === 'math');
  let at = 0, from = 0;
  while (at < source.length) {
    if (source[at] !== '<') { at++; continue; }
    if (source.startsWith('<!--', at)) {
      text(from, at);
      const stop = source.indexOf('-->', at + 4), end = stop < 0 ? source.length : stop + 3;
      const n = new Node(8, at, source); n.end = end; n.data = source.slice(at + 4, stop < 0 ? end : stop); add(n);
      at = from = end; continue;
    }
    if (source[at + 1] === '!' || source[at + 1] === '?') { text(from, at); const end = source.indexOf('>', at); at = from = end < 0 ? source.length : end + 1; continue; }
    const closing = /^<\/([a-zA-Z][^\s/>]*)[^>]*>/.exec(source.slice(at, at + 200));
    if (closing) {
      const name = closing[1].toLowerCase(), end = at + closing[0].length;
      let i = open.length - 1;
      while (i > 0 && open[i].localName.toLowerCase() !== name) i--;
      if (i > 0) { text(from, at); while (open.length - 1 > i) close(at, at); close(at, end); from = end; } else { text(from, at); from = end; }
      at = end; continue;
    }
    const tag = /^<([a-zA-Z][^\s/>]*)/.exec(source.slice(at, at + 100));
    if (!tag) { at++; continue; }
    text(from, at);
    const svg = inSvg() || tag[1].toLowerCase() === 'svg';
    const name = svg ? tag[1] : tag[1].toLowerCase();
    for (const other of ENDS[name] ?? []) {
      for (let i = open.length - 1; i > 0 && !(WALLS.has(open[i].localName) && open[i].localName !== other); i--) {
        if (open[i].localName === other) { while (open.length > i) close(at, at); break; }
      }
    }
    const el = new Node(1, at, source);
    el.localName = name; el.attributes = []; el.childNodes = [];
    let p = at + tag[0].length, selfClosed = false;
    const attr = /[\s/]*([^\s/>=][^\s/>=]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/y;
    for (;;) {
      attr.lastIndex = p;
      const rest = /^\s*(\/?)>/.exec(source.slice(p, p + 200));
      if (rest) { selfClosed = rest[1] === '/'; p += rest[0].length; break; }
      const m = attr.exec(source);
      if (!m) { p = source.indexOf('>', p); p = p < 0 ? source.length : p + 1; break; }
      const key = svg && !m[1].startsWith('nim-') ? m[1] : m[1].toLowerCase();
      if (!el.attributes.some((a) => a.name === key)) el.attributes.push({ name: key, value: decode(m[2] ?? m[3] ?? m[4] ?? '') });
      p = attr.lastIndex;
    }
    el.openEnd = p; el.end = p; el.closeStart = p;
    add(el);
    at = from = p;
    if (VOID.has(name) || (svg && selfClosed)) continue;
    open.push(el);
    if (RAW.has(name) && !svg) {
      const stop = new RegExp(`</${name}[\\s/>]`, 'i').exec(source.slice(p));
      const end = stop ? p + stop.index : source.length;
      text(p, end, name === 'script' || name === 'style');
      const last = stop ? source.indexOf('>', end) + 1 : end;
      close(end, last);
      at = from = last;
    }
  }
  text(from, source.length);
  while (open.length > 1) close(source.length, source.length);
  return root;
}

export const attribute = (el, name) => el.attributes.find((a) => a.name === name)?.value ?? null;
export function* elements(node) { for (const c of node.childNodes ?? []) if (c.nodeType === 1) { yield c; yield* elements(c); } }


/** What a live part shows before its program runs: its fixed things, without the nim- attributes. */
export function still(app) {
  const show = (n) => {
    if (n.nodeType === 3) return escapeText(n.data.replace(/\{\{[\s\S]*?\}\}/g, ' '));
    if (n.nodeType !== 1 || n.localName === 'script') return '';
    if (['nim-if', 'nim-elif', 'nim-else', 'nim-for', 'nim-show'].some((a) => attribute(n, a) != null)) return '';
    const attrs = n.attributes.filter((a) => !a.name.startsWith('nim-') && !a.value.includes('{{')).map((a) => ` ${a.name}${a.value ? `="${escapeAttribute(a.value)}"` : ''}`).join('');
    if (VOID.has(n.localName)) return `<${n.localName}${attrs}>`;
    return `<${n.localName}${attrs}>${n.childNodes.map(show).join('')}</${n.localName}>`;
  };
  return app.childNodes.map(show).join('');
}
