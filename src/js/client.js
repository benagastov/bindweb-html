// client.js - the page's side of the compiler: downloads the toolchain when it
// is needed for the first time, starts the worker and hands it jobs.

import workerSource from 'virtual:worker';

const SIZES = __SIZES__;                 // compressed bytes of each pack

export class Client {
  /** @param {{base: string, onProgress?: (state: {stage: string, loaded?: number, total?: number}) => void}} options */
  constructor({ base, onProgress = () => {} }) {
    this.base = base;
    this.onProgress = onProgress;
    this.jobs = new Map();
    this.nextId = 1;
    this.started = null;
  }

  start() { return (this.started ??= this.#start().catch((e) => { this.started = null; throw e; })); }

  async #start() {
    const [tools, library] = await this.#packs();
    this.onProgress({ stage: 'start' });
    this.worker = await this.#openWorker({ tools, library });
  }

  async #packs() {
    const names = Object.keys(SIZES);
    if (!globalThis.bindwebPacks && location.protocol === 'file:') await addScript(`${this.base}toolchain/packs.js`);
    const inline = globalThis.bindwebPacks;
    if (inline) return names.map((n) => Uint8Array.from(atob(inline[n]), (c) => c.charCodeAt(0)));
    const total = names.reduce((n, k) => n + SIZES[k], 0);
    const got = {};
    const tell = () => this.onProgress({ stage: 'download', total, loaded: Math.min(total, Object.values(got).reduce((a, b) => a + b, 0)) });
    tell();
    return Promise.all(names.map(async (n) => {
      const url = `${this.base}toolchain/${n}.pack?v=${__BUILD__}`;
      let r;
      try { r = await fetch(url); } catch (e) { throw new Error(`The compiler could not be downloaded from ${url} (${e.message}). Is the toolchain folder next to bindweb.js?`); }
      if (!r.ok) throw new Error(`The compiler could not be downloaded: ${url} answered ${r.status}. Is the toolchain folder next to bindweb.js?`);
      if (!r.body) return new Uint8Array(await r.arrayBuffer());
      const parts = []; let size = 0;
      for (const reader = r.body.getReader(); ;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value); size += value.length; got[n] = Math.min(size, SIZES[n]); tell();
      }
      const all = new Uint8Array(size); let at = 0;
      for (const p of parts) { all.set(p, at); at += p.length; }
      return all;
    }));
  }

  #openWorker(packs) {
    return new Promise((ok, no) => {
      // From a blob, so it also works when bindweb.js comes from another server.
      const worker = new Worker(URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' })), { name: 'bindweb-compiler' });
      worker.onerror = (e) => { const err = new Error(`The compiler did not start: ${e.message || 'the page does not allow workers (Content-Security-Policy: worker-src blob:)'}`); no(err); for (const j of this.jobs.values()) j.no(err); };
      worker.onmessage = ({ data }) => {
        if (data.type === 'ready') { ok(worker); return; }
        if (data.id == null) { no(new Error(data.message)); return; }
        const job = this.jobs.get(data.id);
        this.jobs.delete(data.id);
        if (data.type === 'done') job.ok(data.result); else job.no(new Error(data.message));
      };
      worker.postMessage({ type: 'open', ...packs }, [packs.tools.buffer, packs.library.buffer]);
    });
  }

  /** @returns {Promise<{ok: boolean, wasm: Uint8Array|null, messages: string[], failed?: string, timing: object}>} */
  async compile(job) {
    await this.start();
    this.onProgress({ stage: 'compile' });
    let result = this.here ? await this.here.compile(job) : await this.#ask(job);
    // A worker has less room on the stack than the page: 512 KB on an iPad.
    // Code that is nested too deeply for it gets a second chance on the page.
    if (!result.ok && !this.here && result.messages.some((m) => /call stack|too much recursion/i.test(m))) {
      this.here = await this.#openHere();
      this.onProgress({ stage: 'compile' });
      result = await this.here.compile(job);
    }
    this.onProgress({ stage: 'done' });
    return result;
  }

  #ask(job) {
    const id = this.nextId++;
    return new Promise((ok, no) => {
      this.jobs.set(id, { ok, no });
      this.worker.postMessage({ type: 'compile', id, job });
    });
  }

  /** The same compiler on the page's own thread. The page stands still while it works. */
  async #openHere() {
    await addScript(URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' })));
    const [tools, library] = await this.#packs();
    return globalThis.bindwebCompiler.open({ tools, library });
  }
}

/** In an editor's preview: the page around the frame compiles for it. */
export class ParentClient {
  constructor({ onProgress = () => {} }) {
    this.onProgress = onProgress;
    this.jobs = new Map();
    this.nextId = 1;
    window.addEventListener('message', ({ source, data }) => {
      if (source !== window.parent || data?.bindweb !== 'answer') return;
      const job = this.jobs.get(data.id);
      this.jobs.delete(data.id);
      if (data.error) job?.no(new Error(data.error)); else job?.ok(data.result);
    });
  }
  tell(message) { window.parent.postMessage(message, '*'); }
  async compile(job) {
    this.onProgress({ stage: 'compile' });
    const id = this.nextId++;
    const result = await new Promise((ok, no) => { this.jobs.set(id, { ok, no }); this.tell({ bindweb: 'compile', id, job }); });
    this.onProgress({ stage: 'done' });
    return result;
  }
}

export function addScript(src) {
  return new Promise((ok, no) => {
    const el = document.createElement('script');
    el.src = src;
    el.onload = () => { el.remove(); ok(); };
    el.onerror = () => no(new Error(`${src} could not be loaded.`));
    document.head.append(el);
  });
}
