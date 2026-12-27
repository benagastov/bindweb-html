// dom.js - helpers behind the Nim modules: finding elements (with a useful
// error when there is none), events for elements that do not exist yet, and
// updating a live view without losing focus, scroll position or typed text.

import { closest } from './words.js';

const isName = (s) => /^[\w-]+$/.test(s);
const selectorOf = (s) => (isName(s) ? `#${CSS.escape(s)}` : s);

/** Drawing elements live in a namespace of their own. */
const SVG = new Set('svg g path rect circle ellipse line polyline polygon defs use symbol marker linearGradient radialGradient stop clipPath mask pattern text tspan textPath foreignObject animate animateTransform animateMotion image filter feGaussianBlur feOffset feBlend feColorMatrix feMerge feMergeNode feFlood feComposite'.split(' '));

const label = (el) => (el ? (el.cloneNode(false).outerHTML ?? '').replace(/<\/[\w-]+>$/, '') : 'no element');

function missing(root, selector) {
  const sel = selectorOf(selector);
  let message = root ? `Nothing inside ${label(root)} matches "${selector}".` : `Nothing on the page matches "${sel}".`;
  const id = /^#([\w-]+)$/.exec(sel)?.[1], cls = /^\.([\w-]+)$/.exec(sel)?.[1];
  if (id) {
    const guess = closest(id, [...document.querySelectorAll('[id]')].map((e) => e.id).filter(Boolean));
    if (guess) message += ` Did you mean "#${guess}"?`;
  } else if (cls) {
    const guess = closest(cls, new Set([...document.querySelectorAll('[class]')].flatMap((e) => [...e.classList])));
    if (guess) message += ` Did you mean ".${guess}"?`;
  }
  return message;
}

export function helpers(api) {
  const { cleanups } = api;

  // A plain name is an id, or else a tag.
  const seek = (root, selector) => (root ?? document).querySelector(selectorOf(selector))
    ?? (isName(selector) ? (root ?? document).querySelector(selector) : null);
  function find(root, selector) {
    const el = seek(root, selector);
    if (!el) throw new Error(missing(root, selector));
    return el;
  }

  // One pair of listeners on the document per kind of event. They walk from
  // where the event came from to the top and run what fits each element, so
  // inner elements come first and stopPropagation works as usual.
  const delegated = new Map();
  function delegate(type, test, fn, passive = false) {
    let all = delegated.get(type);
    if (!all) {
      delegated.set(type, all = []);
      const run = (e) => {
        // Bubbling events are handled on their way up, the others on their way down.
        if ((e.eventPhase === Event.CAPTURING_PHASE) === e.bubbles) return;
        let stopped = false;
        const stop = e.stopPropagation;
        e.stopPropagation = function () { stopped = true; stop.call(e); };
        let el = e.target instanceof Element ? e.target : e.target?.parentElement;
        for (; el && !stopped; el = e.bubbles ? el.parentElement : null) {
          for (const x of [...all]) if (x.on && x.test(el)) x.fn(e, el);
        }
        delete e.stopPropagation;
      };
      document.addEventListener(type, run, { passive });
      document.addEventListener(type, run, { passive, capture: true });
      cleanups.add(() => { document.removeEventListener(type, run); document.removeEventListener(type, run, { capture: true }); delegated.delete(type); });
    }
    const entry = { test, fn, on: true };
    all.push(entry);
    return () => { entry.on = false; all.splice(all.indexOf(entry) >>> 0, 1); };
  }

  /**
   * Run `fn(event, element)` for an event. `target` is an element, `window`,
   * `document` or a selector. A selector also covers elements that are added
   * later: one listener on the document checks where each event came from.
   */
  function listen(target, type, fn, options) {
    const opts = options ?? {};
    const once = !!opts.once;
    if (Array.isArray(target)) {
      const all = target.map((t) => listen(t, type, fn, options));
      return () => all.forEach((f) => f());
    }
    if (opts.wait > 0) {                     // wait for a pause before running
      let timer = 0; const run = fn;
      fn = (e, el) => { clearTimeout(timer); timer = setTimeout(run, opts.wait * 1000, e, el); };
    }
    let off;
    if (typeof target !== 'string') {
      const run = (e) => { if (once) off(); fn(e, e.currentTarget ?? target); };
      target.addEventListener(type, run, { capture: !!opts.capture, passive: opts.passive });
      off = () => { target.removeEventListener(type, run, { capture: !!opts.capture }); cleanups.delete(off); };
    } else {
      const selector = selectorOf(target);
      document.querySelector(selector);      // a wrong selector fails here, not later
      off = delegate(type, (el) => el.matches(selector), (e, el) => { if (once) off(); fn(e, el); }, opts.passive);
      if (document.readyState !== 'loading' && !document.querySelector(selector)) {
        console.warn(`[bindweb] on "${type}", "${target}": ${missing(null, target)} The handler will run when such an element is added.`);
      }
    }
    cleanups.add(off);
    return off;
  }

  function isKey(e, wanted) {
    const parts = wanted.split('+').map((s) => s.trim().toLowerCase());
    const key = parts.pop() || '+';
    const has = (m) => parts.includes(m);
    const ctrl = has('ctrl') || has('cmd');
    if ((e.ctrlKey || e.metaKey) !== ctrl || e.altKey !== has('alt')) return false;
    if (has('shift') !== e.shiftKey && (has('shift') || key.length > 1)) return false;
    const named = { space: ' ', esc: 'escape', up: 'arrowup', down: 'arrowdown', left: 'arrowleft', right: 'arrowright', plus: '+' }[key] ?? key;
    if (e.key?.toLowerCase() !== named) return false;
    if (ctrl) e.preventDefault();
    return true;
  }

  let memory = null;                       // see storage

  // ---- drawing with the screen ---------------------------------------------------
  const frames = new Map();
  let frameId = 0, lastFrame = 0, asked = 0;
  function draw(now) {
    asked = frames.size ? requestAnimationFrame(draw) : 0;
    const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.1) : 0;
    lastFrame = asked ? now : 0;
    for (const fn of [...frames.values()]) fn(dt);
  }
  cleanups.add(() => { frames.clear(); cancelAnimationFrame(asked); });

  // ---- handlers on elements made in Nim ---------------------------------------
  // They are kept beside the element, not inside it, so a live view can move
  // them from a freshly built element to the one that is already on the page.
  const HANDLERS = Symbol('handlers'), HEARS = Symbol('hears'), DONE = Symbol('done');
  function fire(h, e, el) {
    const keys = h.words.filter((w) => w.startsWith('key:'));
    if (h.words.includes('self') && e.target !== el) return;
    if (keys.length && !keys.some((k) => isKey(e, k.slice(4)))) return;
    if (h.words.includes('once')) {              // stays true when the view is drawn again
      const done = (el[DONE] ??= new Set());
      if (done.has(h.kind)) return;
      done.add(h.kind);
    }
    if (h.words.includes('prevent')) e.preventDefault();
    if (h.words.includes('stop')) e.stopPropagation();
    h.fn(e, el);
  }
  const forWindow = (h) => h.words.includes('window');
  function run(e) { for (const h of [...(this[HANDLERS] ?? [])]) if (h.type === e.type && !forWindow(h)) fire(h, e, this); }
  /** kind is an event's name, then words like "prevent" or "key:enter". "first" comes before the others. */
  function handle(el, kind, fn) {
    const [type, ...words] = kind.split(' '), list = (el[HANDLERS] ??= []), h = { type, words, kind, fn };
    if (words.includes('first')) list.unshift(h); else list.push(h);
    hear(el);
  }
  /** Listen to exactly the events that the element has handlers for. */
  function hear(el) {
    const wanted = new Set((el[HANDLERS] ?? []).filter((h) => !forWindow(h)).map((h) => h.type)), had = (el[HEARS] ??= new Set());
    for (const type of wanted) if (!had.has(type)) { had.add(type); el.addEventListener(type, run); }
    for (const type of had) if (!wanted.has(type)) { had.delete(type); el.removeEventListener(type, run); }
  }
  // Elements on the page whose handlers are about the window: nim-keydown.window
  const watchers = new Map();
  function watchWindow(el) {
    for (const { type } of (el[HANDLERS] ?? []).filter(forWindow)) {
      let all = watchers.get(type);
      if (!all) {
        watchers.set(type, all = new Set());
        listen(window, type, (e) => { for (const x of [...all]) if (!x.isConnected) all.delete(x); else for (const h of [...(x[HANDLERS] ?? [])]) if (h.type === type && forWindow(h)) fire(h, e, x); });
      }
      all.add(el);
    }
  }

  // ---- live views -------------------------------------------------------------
  function sameKind(a, b) {
    return a.nodeType === b.nodeType && a.nodeName === b.nodeName && keyOf(a) === keyOf(b);
  }
  const KEY = Symbol('key');
  const keyOf = (n) => (n.nodeType === 1 ? n[KEY] ?? (n.id || null) : null);

  function morphNode(old, now) {
    old[KEY] = now[KEY];
    if (old.nodeType !== 1) { if (old.nodeValue !== now.nodeValue) old.nodeValue = now.nodeValue; return; }
    for (const { name, value } of [...now.attributes]) if (old.getAttribute(name) !== value) old.setAttribute(name, value);
    for (const { name } of [...old.attributes]) if (!now.hasAttribute(name)) old.removeAttribute(name);
    if (now[HANDLERS] || old[HANDLERS]) { old[HANDLERS] = now[HANDLERS]; hear(old); watchWindow(old); }
    if (old.nodeName !== 'TEXTAREA' && !old.hasAttribute('data-keep')) morphChildren(old, [...now.childNodes]);
    // What a person typed or ticked stays, unless the program has something new.
    if (now[VALUES]) {
      for (const [k, v] of Object.entries(now[VALUES])) {
        // "3." and "3.0" are the number 3 on its way to being typed.
        const typing = now[MODEL] && old === document.activeElement && old.type === 'number' && Number(old[k] || 0) === Number(v);
        if (old[k] !== v && !typing) old[k] = v;
      }
    }
  }
  /** HTML code that never changes, as an element. */
  function fixedPart(code, parent) {
    // Inside a picture, a <circle> has to be read as SVG.
    const svg = parent.namespaceURI === 'http://www.w3.org/2000/svg' && parent.localName !== 'foreignObject';
    const el = (svg ? parsed(`<svg>${code}</svg>`).firstChild : parsed(code)).firstChild.cloneNode(true);
    el[FIXED] = code;
    return el;
  }
  /** Put a new element on the page, with the fixed parts inside it. */
  function insert(parent, node, at) {
    const fill = (n) => { watchWindow(n); for (const c of [...n.childNodes]) if (c[FIXED]) c.replaceWith(fixedPart(c[FIXED], n)); else if (c.nodeType === 1) fill(c); };
    fill(node);
    parent.insertBefore(node, at);
  }
  function morphChildren(parent, list) {
    const keyed = new Map();
    for (const n of parent.childNodes) { const k = keyOf(n); if (k != null) keyed.set(k, n); }
    let at = parent.firstChild;
    for (const now of list) {
      if (now[FIXED]) {                      // HTML code that never changes
        if (at && at[FIXED] === now[FIXED]) at = at.nextSibling;
        else parent.insertBefore(fixedPart(now[FIXED], parent), at);
        continue;
      }
      const key = keyOf(now);
      let old = null;
      if (key != null) { old = keyed.get(key) ?? null; if (old && old.nodeName !== now.nodeName) old = null; keyed.delete(key); }
      else if (at && !at[FIXED] && sameKind(at, now)) old = at;
      if (!old) { insert(parent, now, at); continue; }
      if (old === at) at = at.nextSibling; else parent.insertBefore(old, at);
      morphNode(old, now);
    }
    while (at) { const next = at.nextSibling; at.remove(); at = next; }
  }
  const VALUES = Symbol('values'), MODEL = Symbol('model'), FIXED = Symbol('fixed');
  const fixed = new Map();
  function parsed(code) {
    let t = fixed.get(code);
    if (!t) { t = document.createElement('template'); t.innerHTML = code; fixed.set(code, t); }
    return t.content;
  }

  return {
    api, find, listen, delegate, handle, missing,
    isKey,
    frames(fn) { frames.set(++frameId, fn); if (!asked) asked = requestAnimationFrame(draw); return frameId; },
    stopFrames(id) { frames.delete(id); },
    emit(name, detail) { document.dispatchEvent(new CustomEvent(name, { detail, bubbles: true })); },
    create: (tag) => (SVG.has(tag) ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag)),
    parse(code) { const t = document.createElement('template'); t.innerHTML = code; return t.content; },
    has: (o, k) => o != null && k in Object(o),
    findAll: (root, selector) => [...(root ?? document).querySelectorAll(selector)],
    exists: (root, selector) => !!seek(root, selector),
    children: (el) => [...el.children],
    label,
    /** Make the children of `parent` look like those of `now` (a fragment). */
    morph(parent, now) { morphChildren(parent, [...now.childNodes]); },
    /** What tells an element in a list from its neighbours. */
    setKey(el, key) { el[KEY] = `key:${key}`; },
    /** A property that belongs to the element's state, such as `value`. */
    setValue(el, name, v) { el[name] = v; (el[VALUES] ??= {})[name] = v; },
    /** The text of a field that belongs to a variable: left alone while it still means the same. */
    model(el, v) {
      if (el.type === 'radio') this.setValue(el, 'checked', el.value === v);
      else this.setValue(el, 'value', v);
      el[MODEL] = true;
    },
    /** A place for HTML code that never changes; it is only read when it is new. */
    addStatic(parent, code) { const n = document.createComment(''); n[FIXED] = code; parent.append(n); },
    // Some places forbid storage: frames that are shut off, private windows of
    // some browsers. Programs still run there, only without a memory.
    storage() {
      try { return window.localStorage; } catch {
        const all = new Map();
        return (memory ??= { getItem: (k) => all.get(k) ?? null, setItem: (k, v) => { all.set(k, String(v)); }, removeItem: (k) => { all.delete(k); }, clear: () => all.clear() });
      }
    },
    fragment: () => document.createDocumentFragment(),
    isNode: (v) => v instanceof Node,
    pickFile: (accept) => new Promise((ok) => {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept });
      input.onchange = () => ok(input.files[0] ?? null);
      input.oncancel = () => ok(null);
      input.click();
    }),
    saveFile(name, bytes, type) {
      const url = URL.createObjectURL(new Blob([bytes], { type }));
      Object.assign(document.createElement('a'), { href: url, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    },
  };
}
