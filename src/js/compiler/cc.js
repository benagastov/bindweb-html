// cc.js - C to WebAssembly with wcc (toolchain/wcc/cc.wasm): one object file per
// C file, kept as long as its text does not change, then a link.

import { createWasi, MemFiles, ProcExit } from '../wasi.js';
import { isEmptyUnit, prepareUnit, RAISE_STUB } from './cprep.js';

// What the page may leave out is an import; what JavaScript calls is exported.
const LINK = ['-nostdlib', '-Wl,--allow-undefined', '-Wl,--export-dynamic', '-Wl,--export-table'];
const START = '/usr/lib/crt1.o', LIBRARY = '/usr/lib/libc.a';     // tools/build-libc.mjs

export class CCompiler {
  /** @param {{module: WebAssembly.Module, sysroot: Map<string, Uint8Array>, prologue: string, nimbase: string}} parts */
  constructor({ module, sysroot, prologue, nimbase }) {
    Object.assign(this, { module, sysroot, prologue, nimbase });
    this.objects = new Map();         // name -> { code, object }
  }

  run(args, inputs, output) {
    const files = new MemFiles();
    for (const [path, data] of this.sysroot) files.share(path, data);
    for (const [path, data] of inputs) files.write(path, data);
    let errors = '';
    const wasi = createWasi({ files, args: ['wcc', ...args], onOutput: (s) => { errors += s; } });
    const instance = new WebAssembly.Instance(this.module, { wasi_snapshot_preview1: wasi.imports });
    wasi.setMemory(instance.exports.memory);
    let code = 0;
    try { instance.exports._start(); } catch (e) {
      if (e instanceof ProcExit) code = e.code; else { code = 1; errors += `\nthe C compiler crashed: ${e.message}`; }
    }
    return { code, errors, out: files.read(output) };
  }

  /**
   * @param {{name: string, code: string}[]} units the C files Nim wrote
   * @param {{stack?: number}} options
   * @returns {{ok: boolean, wasm: Uint8Array | null, errors: string, compiled: number}}
   */
  build(units, { stack = 1 << 20 } = {}) {
    const wanted = units.filter((u) => !isEmptyUnit(u.code));
    wanted.push({ name: 'raise-stub.c', code: RAISE_STUB, raw: true });
    const objects = [];
    let compiled = 0;
    for (const { name, code, raw } of wanted) {
      let entry = this.objects.get(name);
      if (!entry || entry.code !== code) {
        const text = raw ? code : prepareUnit(code, this.prologue, this.nimbase);
        const r = this.run(['-c', '-o', '/tmp/u.o', '/tmp/u.c'], [['/tmp/u.c', text]], '/tmp/u.o');
        if (r.code || !r.out) return { ok: false, wasm: null, compiled, errors: `${name}: ${errorLines(r.errors)}` };
        entry = { code, object: r.out };
        this.objects.set(name, entry);
        compiled++;
      }
      objects.push(entry.object);
    }
    const names = objects.map((_, i) => `/tmp/${i}.o`);
    const r = this.run([...LINK, `--stack-size=${stack}`, '-o', '/tmp/app.wasm', START, ...names, LIBRARY], objects.map((o, i) => [names[i], o]), '/tmp/app.wasm');
    if (r.code || !r.out) return { ok: false, wasm: null, compiled, errors: `link: ${errorLines(r.errors)}` };
    return { ok: true, wasm: r.out, compiled, errors: '' };
  }
}

// Nim's C always causes some warnings; only errors matter.
function errorLines(text) {
  return text.split('\n').filter((l) => l.trim() && !/warning/i.test(l) && !/^\s/.test(l)).slice(0, 12).join('\n') || 'failed without a message';
}
