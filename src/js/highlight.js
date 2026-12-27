// highlight.js - colours Nim code, and HTML with Nim in it. Good enough to
// read by, not a parser. The classes: k keyword, s text, n number, c comment,
// t type or attribute.

import { escapeText as escape } from './text.js';

const KEYWORDS = new Set(('addr and as asm bind block break case cast concept const continue converter defer discard distinct div do elif else end enum except export finally for from func if import in include interface is isnot iterator let macro method mixin mod nil not notin object of or out proc ptr raise ref return shl shr static template try tuple type using var when while xor yield').split(' '));
const TOKEN = /("""[\s\S]*?(?:"""(?!")|$)|(?:\b[A-Za-z]\w*)?"""[\s\S]*?(?:"""(?!")|$)|(?:\b[A-Za-z]\w*)?"(?:\\.|[^"\\\n])*"?|'(?:\\.[^']*|[^'\\\n])'|#\[[\s\S]*?(?:\]#|$)|#[^\n]*)|(\b0[xXbBo][\da-fA-F_]+\b|\b\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?(?:'?[iuf]\d+)?\b)|(\b[A-Za-z_]\w*\b)/g;
const span = (kind, s) => (s ? `<span class="${kind}">${escape(s)}</span>` : '');

/** @returns {string} HTML with <span class="k|s|n|c|t"> around words of Nim */
export function highlight(source) {
  let out = '', at = 0;
  for (const m of source.matchAll(TOKEN)) {
    const [all, text, number, word] = m;
    out += escape(source.slice(at, m.index));
    at = m.index + all.length;
    const kind = text ? (text[0] === '#' ? 'c' : 's') : number ? 'n' : KEYWORDS.has(word) ? 'k' : /^[A-Z]\w*[a-z]/.test(word) || /^(int|float|string|bool|char|seq|array|set|void|auto)\d*$/.test(word) ? 't' : '';
    out += kind ? span(kind, all) : escape(all);
  }
  return out + escape(source.slice(at));
}

const PART = /<!--[\s\S]*?(?:-->|$)|\{\{[\s\S]*?(?:\}\}|$)|<(\/?)([A-Za-z!][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)(>?)/g;
const ATTRIBUTE = /([^\s=]+)(\s*=\s*)?("[^"]*"|'[^']*'|[^\s"']+)?/g;
/** The same for a page: tags, and Nim inside scripts, {{ }} and nim- attributes. */
export function highlightPage(source) {
  let out = '', at = 0;
  PART.lastIndex = 0;
  for (let m; (m = PART.exec(source));) {
    const [all, close, name, attributes, end] = m;
    out += escape(source.slice(at, m.index));
    at = m.index + all.length;
    if (all.startsWith('<!--')) { out += span('c', all); continue; }
    if (all.startsWith('{{')) { const done = all.endsWith('}}'); out += span('k', '{{') + highlight(all.slice(2, done ? -2 : undefined)) + (done ? span('k', '}}') : ''); continue; }
    out += span('k', `<${close}${name}`) + attributes.replace(ATTRIBUTE, (_, key, eq, value) => {
      const nim = key.startsWith('nim-') && value && /^["']/.test(value);
      return `\0${span('t', key)}${escape(eq ?? '')}${nim ? span('s', value[0]) + highlight(value.slice(1, -1)) + span('s', value[value.length - 1]) : span('s', value ?? '')}`;
    }).replace(/\0/g, '') + span('k', end);
    if (close || !/^(script|style)$/i.test(name)) continue;
    const stop = new RegExp(`</${name}`, 'i').exec(source.slice(at));
    const body = source.slice(at, stop ? at + stop.index : undefined);
    const type = /type\s*=\s*["']?([\w/-]+)/.exec(attributes)?.[1] ?? '';
    out += /nim$/.test(type) ? highlight(body) : /nim-config/.test(type) ? body.split('\n').map((l) => (/^\s*#/.test(l) ? span('c', l) : escape(l))).join('\n') : escape(body);
    at += body.length;
    PART.lastIndex = at;
  }
  return out + escape(source.slice(at));
}

/** Whether a text is a page (HTML) and not Nim code. */
export const isPage = (code) => /^\s*<[a-z!]/i.test(code);
export const colour = (code) => (isPage(code) ? highlightPage(code) : highlight(code));
