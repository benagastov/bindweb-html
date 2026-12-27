// templates.js - the `nim-` attributes and {{ }} of a page, turned into Nim.
//
//   <button nim-click="count += 1">     code that runs on an event, anywhere
//   <main nim-app> ... </main>          a live part of the page, in which
//     {{ count }}                       shows a value
//     nim-if / nim-elif / nim-else      shows an element or not
//     nim-for="t in todos"              repeats an element
//     nim-show, nim-text, nim-html      hides it, fills it
//     nim-class="done: t.done"          adds classes (also nim-style)
//     nim-model="name"                  ties an input to a variable
//     nim-href="link", nim-attr-x="y"   sets any attribute
//
// The page loader gives this the live DOM, the command line builder a tree from
// html.js. Both have the same shape, so both get the same Nim code.

import { closest, distance } from './words.js';

// The events of a browser. Every other nim- name is an attribute; events of
// your own are written nim-on-name.
const EVENTS = new Set(('abort afterprint animationcancel animationend animationiteration animationstart auxclick beforeinput beforeprint beforetoggle beforeunload blur cancel canplay canplaythrough change click close '
  + 'compositionend compositionstart compositionupdate contextlost contextmenu contextrestored copy cuechange cut dblclick devicemotion deviceorientation drag dragend dragenter dragleave dragover dragstart drop durationchange '
  + 'emptied ended error focus focusin focusout formdata fullscreenchange fullscreenerror gamepadconnected gamepaddisconnected gotpointercapture hashchange input invalid keydown keypress keyup languagechange load loadeddata '
  + 'loadedmetadata loadstart lostpointercapture message mousedown mouseenter mouseleave mousemove mouseout mouseover mouseup offline online orientationchange pagehide pageshow paste pause play playing pointercancel pointerdown '
  + 'pointerenter pointerleave pointermove pointerout pointerover pointerup popstate progress ratechange reset resize scroll scrollend search securitypolicyviolation seeked seeking select selectionchange selectstart slotchange '
  + 'stalled storage submit suspend timeupdate toggle touchcancel touchend touchmove touchstart transitioncancel transitionend transitionrun transitionstart unload visibilitychange volumechange waiting wheel').split(' '));
// HTML code has no capital letters in names, but SVG needs them.
const CAPITALS = Object.fromEntries('viewBox preserveAspectRatio pathLength textLength lengthAdjust startOffset gradientUnits gradientTransform spreadMethod clipPathUnits patternUnits patternTransform markerWidth markerHeight refX refY stdDeviation tableValues'.split(' ').map((n) => [n.toLowerCase(), n]));
const DIRECTIVES = new Set(['app', 'if', 'elif', 'else', 'for', 'show', 'text', 'html', 'class', 'style', 'model', 'key', 'config']);

const quote = (s) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r/g, '').replace(/\n/g, '\\n').replace(/\t/g, '\\t')}"`;
const oneLine = (s) => s.trim().split(/\s*\n\s*/).filter(Boolean).join('; ');
const attributes = (el) => [...el.attributes].map(({ name, value }) => [name, value]);
const isElement = (n) => n.nodeType === 1, isText = (n) => n.nodeType === 3;

/** `click.prevent.once` -> { type: 'click', keys: [...], once, prevent, ... } */
export function eventOf(name) {
  if (!name.startsWith('nim-')) return null;
  let rest = name.slice(4);
  const explicit = rest.startsWith('on-');
  if (explicit) rest = rest.slice(3);
  const [type, ...mods] = rest.split('.');
  if (!explicit && !EVENTS.has(type)) return null;
  const has = (m) => mods.includes(m);
  const keys = mods.filter((m) => !['prevent', 'stop', 'once', 'self', 'outside', 'window'].includes(m));
  return { type, keys, prevent: has('prevent') || type === 'submit', stop: has('stop'), once: has('once'), self: has('self'), window: has('window') };
}

/** "Did you mean" for a nim- name that is neither an event nor one of the words above. */
function meant(name, tag, at) {
  const word = name.slice(4).split('.')[0];
  if (word.includes('-') || DIRECTIVES.has(word) || EVENTS.has(word) || word.length < 3) return;
  const near = closest(word, [...EVENTS, ...DIRECTIVES]);
  if (near && distance(word, near) === 1) throw new TemplateError(`There is no ${name} (on <${tag}>). Did you mean nim-${near}? For an attribute with that name, write nim-attr-${word}.`, at);
}
/** The first {{ }} in a page that has no live part at all: somebody forgot nim-app. */
export function forgotten(root) {
  if (findApps(root).length) return null;
  const visit = (n) => {
    for (const c of n.childNodes) {
      if (isText(c)) { const m = /\{\{\s*[A-Za-z][^{}]*\}\}/.exec(c.data); if (m) return m[0]; } else if (isElement(c) && !/^(script|style|pre|code|textarea|template|bindweb-)/.test(c.localName)) { const m = visit(c); if (m) return m; }
    }
    return null;
  };
  return visit(root);
}

/** Every piece of event code below `root`, outside live parts. */
export function collectHandlers(root) {
  const found = new Set(), types = new Set();
  const visit = (el, inApp) => {
    const list = attributes(el), isApp = list.some(([n]) => n === 'nim-app');
    for (const [name, value] of list) {
      const e = eventOf(name);
      if (e && !inApp && value.trim()) { found.add(value); types.add(e.window ? `window:${e.type}` : e.type); }
      if (!e && !inApp && name.startsWith('nim-') && name !== 'nim-app') {
        meant(name, el.localName, el.start);
        throw new TemplateError(`${name} on <${el.localName}> only works inside a live part. Put nim-app on an element around it, for example <main nim-app>.`, el.start);
      }
    }
    const inside = inApp || isApp;
    for (const c of el.childNodes) if (isElement(c) && c.localName !== 'script' && c.localName !== 'style') visit(c, inside);
  };
  if (isElement(root)) visit(root, false); else for (const c of root.childNodes) if (isElement(c)) visit(c, false);
  return { codes: [...found], types: [...types] };
}

export function findApps(root) {
  const apps = [];
  const visit = (el) => {
    if (attributes(el).some(([n]) => n === 'nim-app')) { apps.push(el); return; }
    for (const c of el.childNodes) if (isElement(c)) visit(c);
  };
  if (isElement(root)) visit(root); else for (const c of root.childNodes) if (isElement(c)) visit(c);
  return apps;
}

export class TemplateError extends Error {
  constructor(message, at) { super(message); this.at = at; }        // at: place in the HTML text, when known
}

/**
 * Nim code that draws the live parts.
 * @returns {{code: string, origins: object[]}} origins[i] says where line i+1 came from
 */
export function compileApps(apps) {
  const lines = [], origins = [];
  let count = 0;
  const emit = (depth, code, origin = null) => { lines.push('  '.repeat(depth) + code); origins.push(origin); };
  const about = (el, name, value) => ({ attribute: name, value, tag: el.localName, at: el.start });

  const isLive = (n) => (isText(n) ? n.data.includes('{{')
    : isElement(n) && (attributes(n).some(([name, v]) => name.startsWith('nim-') || v.includes('{{')) || [...n.childNodes].some(isLive)));

  // "a {{ b }} c" as a list of ['text', s] and ['code', s]
  function pieces(text, el) {
    const out = [];
    let at = 0;
    for (let open; (open = text.indexOf('{{', at)) >= 0;) {
      const close = text.indexOf('}}', open + 2);
      if (close < 0) throw new TemplateError(`"{{" has no "}}" in <${el.localName}>: ${text.slice(open, open + 40).trim()}`, el.start);
      if (open > at) out.push(['text', text.slice(at, open)]);
      const code = text.slice(open + 2, close).trim();
      if (code) out.push(['code', code]);
      at = close + 2;
    }
    if (at < text.length) out.push(['text', text.slice(at)]);
    return out;
  }
  // "done: t.done, big: n > 3" -> [["done", "t.done"], ["big", "n > 3"]], or null when it is one expression
  function rules(value) {
    if (!/^\s*[\w-]+\s*:(?!:)/.test(value)) return null;
    const out = []; let depth = 0, text = '', quoted = false;
    for (const c of `${value},`) {
      if (c === '"') quoted = !quoted;
      if (!quoted) { if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--; }
      if (c === ',' && !depth && !quoted) { const i = text.indexOf(':'); if (i > 0) out.push([text.slice(0, i).trim(), text.slice(i + 1).trim()]); text = ''; } else text += c;
    }
    return out;
  }

  function nodes(list, parent, depth, el) {
    let chain = false;                      // whether an nim-if came just before
    let wrote = false;
    for (const n of list) {
      if (isText(n)) {
        if (!n.data.trim() && chain) continue;
        if (n.data) { wrote = true; for (const [kind, s] of pieces(n.data, el)) emit(depth, kind === 'text' ? `live.bwText(${parent}, ${quote(s)})` : `live.addNode(${parent}, (${oneLine(s)}))`, kind === 'code' ? { text: s, tag: el.localName, at: n.start } : null); }
        chain = false; continue;
      }
      if (!isElement(n) || n.localName === 'script') continue;
      wrote = true;
      chain = element(n, parent, depth, chain);
    }
    if (!wrote) emit(depth, 'discard');
  }

  function element(el, parent, depth, chain) {
    const all = attributes(el);
    const get = (name) => all.find(([n]) => n === name)?.[1];
    if (!isLive(el)) { emit(depth, `live.bwStatic(${parent}, ${quote(outer(el))})`); return false; }
    let isChain = false;
    const loop = get('nim-for');
    if (loop != null) {
      const m = /^\s*(\(?[\w`,\s]+\)?)\s+in\s+([\s\S]+)$/.exec(loop);
      if (!m) throw new TemplateError(`nim-for="${loop}" on <${el.localName}> must look like nim-for="item in items".`, el.start);
      const names = m[1].replace(/[()]/g, '').split(',').map((s) => s.trim()).filter(Boolean);
      emit(depth++, `for ${names.join(', ')} in ${oneLine(m[2])}:`, about(el, 'nim-for', loop));
    }
    for (const [name, word] of [['nim-if', 'if'], ['nim-elif', 'elif'], ['nim-else', 'else']]) {
      const cond = get(name);
      if (cond == null) continue;
      if (word !== 'if' && !chain) throw new TemplateError(`${name} on <${el.localName}> needs an element with nim-if just before it.`, el.start);
      emit(depth++, word === 'else' ? 'else:' : `${word} ${oneLine(cond)}:`, about(el, name, cond));
      isChain = word !== 'else' && loop == null;
      break;
    }
    const me = `e${++count}`;
    if (el.localName === 'template' || el.localName === 'slot') {
      nodes(el.content ? el.content.childNodes : el.childNodes, parent, depth, el);
      return isChain;
    }
    const plain = all.filter(([n, v]) => !n.startsWith('nim-') && !v.includes('{{'));
    emit(depth, `let ${me} {.used.} = live.bwElement(${parent}, ${quote(el.localName)}${plain.map(([n, v]) => `, ${quote(n)}, ${quote(v)}`).join('')})`);
    for (const [name, value] of all) {
      if (name.startsWith('nim-') && !eventOf(name)) meant(name, el.localName, el.start);
      if (!name.startsWith('nim-') && value.includes('{{')) {
        const parts = pieces(value, el).map(([kind, s]) => (kind === 'text' ? quote(s) : `$(${oneLine(s)})`));
        emit(depth, `live.attribute(${me}, ${quote(name)}, ${parts.join(' & ')})`, about(el, name, value));
        continue;
      }
      if (!name.startsWith('nim-')) continue;
      const what = name.slice(4), code = oneLine(value), from = about(el, name, value);
      if (['for', 'if', 'elif', 'else', 'app', 'model', 'text', 'html'].includes(what)) continue;
      const e = eventOf(name);
      if (e) {
        const extra = [...(e.prevent ? ['prevent'] : []), ...(e.stop ? ['stop'] : []), ...e.keys.map((k) => `key:${k}`), ...(e.self ? ['self'] : []), ...(e.once ? ['once'] : []), ...(e.window ? ['window'] : [])];
        emit(depth, `live.bwOn(${me}, ${quote([e.type, ...extra].join(' '))}, (${code}))`, from);
      } else if (what === 'show') emit(depth, `live.attribute(${me}, "hidden", not (${code}))`, from);
      else if (what === 'key') emit(depth, `live.attribute(${me}, "key", $(${code}))`, from);
      else if (what === 'class' || what === 'style') {
        const list = rules(value);
        if (!list) emit(depth, what === 'class' ? `live.bwClasses(${me}, (${code}))` : `live.attribute(${me}, "style", $(${code}))`, from);
        else for (const [key, expr] of list) emit(depth, what === 'class' ? `live.bwClass(${me}, ${quote(key)}, (${oneLine(expr)}))` : `live.bwStyle(${me}, ${quote(key)}, $(${oneLine(expr)}))`, from);
      } else { const attr = what.replace(/^attr-/, ''); emit(depth, `live.attribute(${me}, ${quote(CAPITALS[attr] ?? attr)}, (${code}))`, from); }
    }
    const text = get('nim-text'), raw = get('nim-html'), model = get('nim-model');
    if (text != null) emit(depth, `live.addNode(${me}, (${oneLine(text)}))`, about(el, 'nim-text', text));
    else if (raw != null) emit(depth, `live.addNode(${me}, live.Html($(${oneLine(raw)})))`, about(el, 'nim-html', raw));
    else if (el.childNodes.length) nodes(el.childNodes, me, depth, el);
    if (model != null) emit(depth, `live.bwModel(${me}, ${oneLine(model)})`, about(el, 'nim-model', model));
    return isChain;
  }

  apps.forEach((app, i) => {
    emit(0, `live.bwApp(${i}, proc (p: live.Element) =`);
    count = 0;
    nodes(app.childNodes, 'p', 1, app);
    lines[lines.length - 1] += ')';
  });
  return { code: lines.join('\n'), origins };
}

/** An element as HTML code; the tree of html.js brings its own. */
function outer(el) {
  if (typeof el.outerHTML === 'string') return el.outerHTML;
  throw new Error('no HTML code for this element');
}

/** While the program is on its way: show the page's fixed parts, hide the rest, take no clicks. */
export function skeleton(app) {
  app.inert = true;
  const visit = (el) => {
    for (const n of [...el.childNodes]) {
      if (isText(n)) { if (n.data.includes('{{')) n.data = n.data.replace(/\{\{[\s\S]*?\}\}/g, ' '); continue; }
      if (!isElement(n)) continue;
      const names = attributes(n).map(([name]) => name);
      if (names.some((x) => ['nim-if', 'nim-elif', 'nim-else', 'nim-for', 'nim-show'].includes(x))) n.hidden = true;
      visit(n);
    }
  };
  visit(app);
}
