// nim.js - the Nim compiler (toolchain/nim/bwnim.wasm), driven step by step.
//
// A compile has a slow part that is the same every time (the `system` module and
// the libraries) and a fast part (the page's own code). After the slow part the
// compiler's memory is copied. Every later compile puts the copy back and only
// does the fast part.

import BwNim from '../../../toolchain/nim/bwnim.cjs';

const MAIN = '/app/bindweb_page.nim';
const OUT = '/out';

export class NimCompiler {
  /**
   * @param {{module: WebAssembly.Module, library: Map<string, Uint8Array>}} parts
   *   library: every source file the compiler may read, by absolute path
   */
  constructor({ module, library }) {
    this.wasm = module;
    this.library = library;
    this.ready = null;       // { key, m, saved, known }
  }

  async instance() {
    const lines = [];
    const m = await BwNim({
      instantiateWasm: (imports, done) => { WebAssembly.instantiate(this.wasm, imports).then((i) => done(i, this.wasm)); return {}; },
      print: (s) => lines.push(s), printErr: (s) => lines.push(s),
    });
    m.lines = lines;
    const { FS } = m;
    const dirs = new Set();
    for (const [path, data] of this.library) {
      const dir = path.slice(0, path.lastIndexOf('/'));
      if (!dirs.has(dir)) { FS.mkdirTree(dir); dirs.add(dir); }
      FS.writeFile(path, data, { canOwn: true });
    }
    for (const dir of ['/project', '/app', OUT, '/proc/self', '/lib']) FS.mkdirTree(dir);
    // The compiler finds its library next to its own program file.
    FS.symlink('/nim/bin/nim', '/proc/self/exe');
    return m;
  }

  /** Run one step. A fatal error ends the step with an exception. */
  step(m, name) {
    try { return m[`_bw_${name}`](); } catch (e) {
      if (e && typeof e === 'object' && 'status' in e) return e.status || 1;
      m.lines.push(`Error: the compiler itself failed (${e?.message ?? e})`);
      this.ready = null;
      return 1;
    }
  }

  save(m) { return m.HEAPU8.slice(); }
  restore(m, saved) {
    const heap = m.HEAPU8;
    heap.set(saved);
    if (heap.length > saved.length) heap.fill(0, saved.length);
  }

  /**
   * Compile to C.
   * @param {{flags: string[], files: Map<string, string|Uint8Array>, imports: string[]}} job
   *   files: the page's own sources by absolute path, with /app/main.nim
   *   imports: library modules the sources import, compiled once and kept
   * @returns {Promise<{ok: boolean, lines: string[], units: {name: string, code: string}[], reused: boolean}>}
   */
  async compile({ flags, files, imports }) {
    const key = flags.join('\n');
    let state = this.ready;
    const reused = state?.key === key;
    if (!reused) {
      const m = await this.instance();
      m.FS.writeFile('/project/args', [...flags, `--nimcache:${OUT}`, MAIN].join('\n'));
      m.FS.writeFile(MAIN, '');
      m._NimMain();
      if (this.step(m, 'init')) return { ok: false, lines: m.lines, units: [], reused };
      state = this.ready = { key, m, known: new Set(), saved: null, count: 0, own: [] };
      m.lines.length = 0;
    } else this.restore(state.m, state.saved);
    const { m } = state;
    const { FS } = m;
    for (const path of state.own) { try { FS.unlink(path); } catch { /* not there */ } }
    state.own = [];

    const more = imports.filter((name) => !state.known.has(name));
    if (more.length) {
      const path = `/project/more${++state.count}.nim`;
      FS.writeFile(path, `{.warning[UnusedImport]: off.}\n${more.map((name) => `import ${name}\n`).join('')}`);
      FS.writeFile('/project/next', path);
      if (this.step(m, 'extend')) {
        // Let the page's own compile report it, with the page's line numbers.
        if (this.ready) { if (state.saved) this.restore(m, state.saved); else this.ready = null; }
        if (!this.ready) return this.compile({ flags, files, imports: [] });
      } else for (const name of more) state.known.add(name);
      m.lines.length = 0;
    }
    if (more.length || !state.saved) state.saved = this.save(m);

    for (const [path, text] of files) {
      const dir = path.slice(0, path.lastIndexOf('/'));
      if (dir) FS.mkdirTree(dir);
      FS.writeFile(path, text);
      state.own.push(path);
    }
    for (const name of FS.readdir(OUT)) if (name[0] !== '.') FS.unlink(`${OUT}/${name}`);
    const code = this.step(m, 'compile');
    const lines = m.lines.splice(0);
    if (code) return { ok: false, lines, units: [], reused };
    const units = FS.readdir(OUT).filter((n) => n.endsWith('.nim.c')).sort()
      .map((name) => ({ name, code: FS.readFile(`${OUT}/${name}`, { encoding: 'utf8' }) }));
    return { ok: units.length > 0, lines, units, reused };
  }
}
