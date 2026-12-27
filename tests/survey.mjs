// Tries every module of the standard library that is in the pack: does a program
// that imports it compile and link? Writes docs/data/modules.json.
import { mkdirSync, writeFileSync } from 'node:fs';
import { loadCompiler, ROOT } from '../tools/toolchain-node.mjs';
import { MAIN } from '../src/js/program.js';

const c = await loadCompiler({ packed: true });
const names = [...c.library.keys()].filter((p) => /^\/nim\/lib\/(std|pure|pure\/collections|core)\/\w+\.nim$/.test(p)).map((p) => p.split('/').pop().replace('.nim', ''));
const only = process.argv.slice(2);
const result = {};
for (const name of [...new Set(names)].sort()) {
  if (only.length && !only.includes(name)) continue;
  c.nim.ready = null;                    // every module on its own
  const r = await c.compile({ files: { [MAIN]: `import std/${name}\necho "ok"\n` } }).catch((e) => ({ ok: false, messages: [String(e)] }));
  result[name] = r.ok;
  if (!r.ok) console.log(name.padEnd(20), r.messages.join('\n').split('\n').find((l) => /Error|incomplete|error/.test(l))?.slice(0, 170));
}
const good = Object.keys(result).filter((k) => result[k]);
console.log(`${good.length} work: ${good.join(' ')}`);
if (!only.length) { mkdirSync(`${ROOT}docs/data`, { recursive: true }); writeFileSync(`${ROOT}docs/data/modules.json`, JSON.stringify(result, null, 1)); }
