// config.js - reads a page's settings, written as JSON or TOML.

/** Settings a page may use. Anything else is probably a typing mistake. */
const KNOWN = {
  files: 'object', packages: 'array', js_modules: 'object', define: 'array', flags: 'array',
  mode: 'string', errors: 'string', stack: 'number', name: 'string',
};

export function parseConfig(text, where = 'the settings') {
  const t = text.trim();
  if (!t) return {};
  let config;
  try { config = t[0] === '{' ? JSON.parse(t) : parseToml(t); } catch (e) { throw new Error(`Cannot read ${where}: ${e.message}`); }
  for (const [key, value] of Object.entries(config)) {
    const want = KNOWN[key];
    if (!want) throw new Error(`${where[0].toUpperCase()}${where.slice(1)} have no option "${key}". Known options: ${Object.keys(KNOWN).join(', ')}.`);
    const is = Array.isArray(value) ? 'array' : typeof value;
    if (is !== want) throw new Error(`The option "${key}" must be ${want === 'array' ? 'a list, like ["a", "b"]' : want === 'object' ? 'a table of names and values' : `a ${want}`}.`);
  }
  return config;
}

export function mergeConfig(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = Array.isArray(v) ? [...(a[k] ?? []), ...v] : typeof v === 'object' ? { ...a[k], ...v } : v;
  return out;
}

/** The part of TOML that settings need: tables, strings, numbers, booleans, lists. */
export function parseToml(text) {
  const root = {};
  let table = root, at = 0, line = 1;
  const fail = (what) => { throw new Error(`line ${line}: ${what}`); };
  const blank = (newlines) => {
    for (;;) {
      const c = text[at];
      if (c === ' ' || c === '\t' || c === '\r') at++;
      else if (c === '#') while (at < text.length && text[at] !== '\n') at++;
      else if (newlines && c === '\n') { at++; line++; } else return;
    }
  };
  const string = () => {
    const q = text[at];
    if (text.startsWith(q.repeat(3), at)) {
      const end = text.indexOf(q.repeat(3), at + 3);
      if (end < 0) fail('a text that starts with three quotes does not end');
      const s = text.slice(at + 3, end).replace(/^\n/, '');
      line += (s.match(/\n/g) ?? []).length; at = end + 3; return s;
    }
    let s = '';
    for (at++; text[at] !== q; at++) {
      if (at >= text.length || text[at] === '\n') fail('a text does not end: a quotation mark is missing');
      if (text[at] === '\\' && q === '"') { at++; s += { n: '\n', t: '\t', r: '\r' }[text[at]] ?? (text[at] === 'u' ? String.fromCodePoint(parseInt(text.slice(at + 1, at += 4) + text[at], 16)) : text[at]); } else s += text[at];
    }
    at++;
    return s;
  };
  const key = () => {
    const parts = [];
    do {
      if (parts.length) at++;
      blank();
      if (text[at] === '"' || text[at] === "'") parts.push(string());
      else { const m = /^[\w-]+/.exec(text.slice(at, at + 200)); if (!m) fail(`a name is missing before "${text.slice(at, at + 10).split('\n')[0]}"`); parts.push(m[0]); at += m[0].length; }
      blank();
    } while (text[at] === '.');
    return parts;
  };
  const enter = (from, parts) => parts.reduce((t, k) => {
    const next = (t[k] ??= {});
    return Array.isArray(next) ? next[next.length - 1] : next;
  }, from);
  const value = () => {
    blank();
    const c = text[at];
    if (c === '"' || c === "'") return string();
    if (c === '[') {
      const list = [];
      for (at++, blank(true); text[at] !== ']'; blank(true)) { list.push(value()); blank(true); if (text[at] === ',') at++; else if (text[at] !== ']') fail('a comma or ] is missing in a list'); }
      at++; return list;
    }
    if (c === '{') {
      const t = {};
      for (at++, blank(); text[at] !== '}'; blank()) { pair(t); blank(); if (text[at] === ',') at++; else if (text[at] !== '}') fail('a comma or } is missing'); }
      at++; return t;
    }
    const word = /^[^\s,\]}#]+/.exec(text.slice(at, at + 100))?.[0] ?? '';
    at += word.length;
    if (word === 'true') return true;
    if (word === 'false') return false;
    const n = Number(word.replace(/_/g, ''));
    if (word === '' || Number.isNaN(n)) fail(`"${word}" is not a value. Texts need quotation marks`);
    return n;
  };
  const pair = (into) => {
    const parts = key();
    if (text[at] !== '=') fail(`"=" is missing after ${parts.join('.')}`);
    at++;
    enter(into, parts.slice(0, -1))[parts[parts.length - 1]] = value();
  };
  for (blank(true); at < text.length; blank(true)) {
    if (text[at] === '[') {
      const many = text[at + 1] === '[';
      at += many ? 2 : 1;
      const parts = key();
      if (!text.startsWith(many ? ']]' : ']', at)) fail('a table name must end with ]');
      at += many ? 2 : 1;
      if (many) { const list = (enter(root, parts.slice(0, -1))[parts[parts.length - 1]] ??= []); list.push(table = {}); } else table = enter(root, parts);
    } else pair(table);
    blank();
    if (at < text.length && text[at] !== '\n') fail(`"${text.slice(at, at + 12).split('\n')[0]}" is not expected here`);
  }
  return root;
}
