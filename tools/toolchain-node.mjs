// Loads the toolchain from this folder's sources, for Node (tests and tools).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { Compiler } from '../src/js/compiler/service.js';

export const ROOT = new URL('..', import.meta.url).pathname;

export function walk(dir, base = dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, base, out); else out.push(relative(base, path));
  }
  return out;
}

/** packed: use exactly the files that go into dist/toolchain/library.pack */
export async function loadCompiler({ nimLib = '/opt/nim-2.0.14/lib', packed = false } = {}) {
  const read = (p) => readFileSync(join(ROOT, p));
  if (packed) {
    const { open } = await import('../src/js/compiler/worker.js');
    return open({ tools: new Uint8Array(read('dist/toolchain/tools.pack')), library: new Uint8Array(read('dist/toolchain/library.pack')) });
  }
  const library = new Map();
  for (const p of walk(nimLib)) if (/\.nim(ble)?$/.test(p)) library.set(`/nim/lib/${p}`, new Uint8Array(readFileSync(join(nimLib, p))));
  for (const p of walk(join(ROOT, 'src/nim'))) library.set(`/bindweb/${p}`, new Uint8Array(read(`src/nim/${p}`)));
  const sysroot = new Map(walk(join(ROOT, 'toolchain/sysroot')).map((p) => [`/${p}`, new Uint8Array(read(`toolchain/sysroot/${p}`))]));
  return new Compiler({
    nim: await WebAssembly.compile(read('toolchain/nim/bwnim.wasm')), cc: await WebAssembly.compile(read('toolchain/wcc/cc.wasm')),
    sysroot, library, prologue: read('toolchain/wcc/prologue.h').toString(), nimbase: read('toolchain/nim/nimbase.h').toString(),
  });
}
