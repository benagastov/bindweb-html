// Reads the library's public names, signatures and comments with `nim jsondoc`
// and writes docs/data/api.json. Only needed after a change in src/nim; needs Nim.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempFolder } from '../tests/temp.mjs';
import { ROOT } from './toolchain-node.mjs';

const nim = process.env.NIM ?? '/opt/nim-2.0.14/bin/nim';
const MODULES = ['dom', 'events', 'tags', 'live', 'show', 'aio', 'net', 'store', 'js'];
const temp = tempFolder('api');
const umbrella = readFileSync(join(ROOT, 'src/nim/bindweb.nim'), 'utf8');

/** Names that `import bindweb` leaves out: they are for the library itself. */
const hidden = (module) => new Set((new RegExp(`^export ${module} except ((?:[^\\n]*,\\n)*[^\\n]*)`, 'm').exec(umbrella)?.[1] ?? '').split(/[\s,]+/).filter(Boolean).map((s) => s.toLowerCase()));
const clean = (code) => code
  .replace(/\s*\{\.[^}]*\}/g, (p) => { const keep = /\b(discardable|async)\b/.exec(p); return keep ? ` {.${keep[1]}.}` : ''; })
  .replace(/`gensym\d+/g, '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').replace(/\s*##.*$/, '').trim();

// Names whose signature says it all, or that a template makes.
const SIMPLE = {
  id: 'The element\'s id.', title: 'The text that appears when the mouse rests on the element; for `page`, the title in the browser\'s tab.', href: 'Where a link goes.', src: 'The address of a picture, video or frame.',
  placeholder: 'The grey text in an empty input.', name: 'The name of an input in its form.', hidden: 'Whether the element is hidden. See also `show` and `hide`.', disabled: 'Whether a button or input takes no input.',
  draggable: 'Whether the element can be dragged.', body: 'The `<body>` of the page.', head: 'The `<head>` of the page.', len: 'How many there are.', items: 'All of them, for a loop.', del: 'Remove an entry.',
  '.': 'A rule of an element\'s own style: `el.style.color`.', '.=': 'Set a rule: `el.style.color = "red"`.', ctrl: 'Whether Ctrl is held down.', shift: 'Whether Shift is held down.', alt: 'Whether Alt (Option) is held down.',
  '[]': 'The value kept under a name.', '[]=': 'Keep or set a value under a name.', isUndefined: 'Whether the value is `undefined`.', isNull: 'Whether the value is `null`.',
  text: 'The answer as text.', json: 'The answer as JSON: a `JsValue`, or your own type with `json(MyType)`.', bytes: 'The answer as bytes, in a string.',
};
const out = {};
for (const module of MODULES) {
  const file = join(temp, `${module}.json`);
  execFileSync(nim, ['jsondoc', '--hints:off', '--warnings:off', '--mm:orc', `--path:${join(ROOT, 'src/nim')}`, `-o:${file}`, join(ROOT, `src/nim/bindweb/${module}.nim`)], { stdio: ['ignore', 'ignore', 'pipe'] });
  const doc = JSON.parse(readFileSync(file, 'utf8')), skip = hidden(module);
  const entries = new Map();
  for (const e of doc.entries) {
    const base = e.name.replace(/`/g, ''), key = /^\w+=$/.test(base) ? base.slice(0, -1) : base;
    if (skip.has(base.toLowerCase()) || skip.has(key.toLowerCase()) || /^(bw[A-Z]|=[a-z])/.test(base) || base === '==' || (module === 'dom' && base === 'toJs')) continue;
    const kind = e.type.replace(/^sk/, '').toLowerCase();
    const about = e.description ?? '';
    // Fields of a type carry their own comments.
    let code = kind === 'type' ? e.code.replace(/\s*\{\.[^}]*\}/g, '').replace(/ {2,}## /g, '\n      ## ').replace(/[ \t]+$/gm, '').replace(/\n{2,}/g, '\n').replace(/^(\w+)/, 'type $1') : clean(e.code);
    if (kind === 'const' || kind === 'let') code = `${kind} ${key}`;
    const old = entries.get(key);
    if (old && old.kind !== 'type') { if (!old.code.includes(code)) old.code.push(code); if (about && !old.about.includes(about)) old.about.push(about); } else if (!old) entries.set(key, { name: key, kind, code: [code], about: about ? [about] : [] });
  }
  for (const e of entries.values()) if (!e.about.length && SIMPLE[e.name]) e.about.push(SIMPLE[e.name]);
  out[module] = { about: doc.moduleDescription, entries: [...entries.values()] };
  console.log(module.padEnd(8), `${entries.size} names, ${[...entries.values()].filter((e) => !e.about.length).length} without a text`);
}
writeFileSync(join(ROOT, 'docs/data/api.json'), `${JSON.stringify(out, null, 1)}\n`);
