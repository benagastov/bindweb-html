// worker.js - the compiler's own thread, so the page never freezes.

import { gunzip, untar } from './archive.js';
import { Compiler } from './service.js';

let compiler = null;

/** Build a Compiler from the two packs. Also used without a worker. */
export async function open({ tools, library }) {
  const [a, b] = await Promise.all([gunzip(tools).then(untar), gunzip(library).then(untar)]);
  const text = (name) => new TextDecoder().decode(a.get(name));
  const [nim, cc] = await Promise.all([WebAssembly.compile(a.get('nim.wasm')), WebAssembly.compile(a.get('cc.wasm'))]);
  const sysroot = new Map();
  for (const [path, data] of a) if (path.startsWith('usr/')) sysroot.set(`/${path}`, data);
  const lib = new Map();
  for (const [path, data] of b) lib.set(`/${path}`, data);
  return new Compiler({ nim, cc, sysroot, library: lib, prologue: text('prologue.h'), nimbase: text('nimbase.h') });
}

let line = Promise.resolve();          // one job at a time, in order
if (typeof WorkerGlobalScope === 'undefined' || !(self instanceof WorkerGlobalScope)) globalThis.bindwebCompiler = { open };      // see client.js
else {
  self.onmessage = ({ data }) => {
    line = line.then(async () => {
      try {
        if (data.type === 'open') { compiler = await open(data); self.postMessage({ type: 'ready' }); return; }
        const r = await compiler.compile(data.job);
        self.postMessage({ type: 'done', id: data.id, result: r }, r.wasm ? [r.wasm.buffer] : []);
      } catch (e) {
        self.postMessage({ type: 'failed', id: data.id, message: String(e?.message ?? e) });
      }
    });
  };
}
