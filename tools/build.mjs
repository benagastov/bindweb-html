// Builds dist/: the folder you copy to a web server (or open from a USB stick).
//   node tools/build.mjs            everything
//   node tools/build.mjs --js       only the JavaScript (the packs stay)
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { untar } from '../src/js/compiler/archive.js';
import { standardLibrary } from './library.mjs';
import { tar } from './tar.mjs';
import { ROOT, walk } from './toolchain-node.mjs';
import { slim } from './slim.mjs';

const NIM_LIB = process.env.NIM_LIB ?? '/opt/nim-2.0.14/lib';
const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const dist = join(ROOT, 'dist');
const read = (p) => readFileSync(join(ROOT, p));
const hash = (...parts) => { const h = createHash('sha256'); for (const p of parts) h.update(p); return h.digest('hex').slice(0, 12); };
const out = (name, data) => { writeFileSync(join(dist, name), data, { mode: 0o644 }); return data.length; };
const kb = (n) => `${Math.round(n / 1024)} KB`;
mkdirSync(join(dist, 'toolchain'), { recursive: true });

// ---- packs ------------------------------------------------------------------
function packs() {
  const tools = new Map([
    ['nim.wasm', read('toolchain/nim/bwnim.wasm')], ['nimbase.h', read('toolchain/nim/nimbase.h')],
    ['cc.wasm', read('toolchain/wcc/cc.wasm')], ['prologue.h', read('toolchain/wcc/prologue.h')],
  ]);
  for (const p of walk(join(ROOT, 'toolchain/sysroot'))) tools.set(p, read(`toolchain/sysroot/${p}`));
  const library = new Map();
  if (existsSync(NIM_LIB)) {
    for (const [p, data] of standardLibrary(NIM_LIB)) library.set(`nim/lib/${p}`, data);
    const nimDist = join(NIM_LIB, '../dist/checksums/src/checksums');
    for (const p of walk(nimDist)) library.set(`nim/dist/checksums/src/checksums/${p}`, Buffer.from(slim(readFileSync(join(nimDist, p), 'utf8'))));
  } else {
    // Without Nim on this computer, its library comes from the last build.
    console.log(`(no Nim in ${NIM_LIB}: its library is taken from dist/toolchain/library.pack)`);
    for (const [p, data] of untar(gunzipSync(read('dist/toolchain/library.pack')))) if (p.startsWith('nim/')) library.set(p, Buffer.from(data));
  }
  for (const p of walk(join(ROOT, 'src/nim'))) {
    const text = read(`src/nim/${p}`).toString();
    library.set(`bindweb/${p}`, Buffer.from(p.endsWith('.nim') ? slim(text) : text));
  }
  for (const [name, files] of Object.entries({ tools, library })) {
    const data = gzipSync(tar(files), { level: 9 });
    console.log(`toolchain/${name}.pack`.padEnd(34), kb(out(`toolchain/${name}.pack`, data)), `(${files.size} files)`);
  }
}
if (!process.argv.includes('--js') || !existsSync(join(dist, 'toolchain/library.pack'))) packs();
const packFiles = Object.fromEntries(['tools', 'library'].map((n) => [n, readFileSync(join(dist, `toolchain/${n}.pack`))]));

// ---- JavaScript ---------------------------------------------------------------
const common = { bundle: true, write: false, minify: !process.env.READABLE, target: ['es2022'], legalComments: 'none', logLevel: 'warning', absWorkingDir: ROOT };
const one = async (options) => (await build({ ...common, ...options })).outputFiles[0].text;
const worker = await one({ entryPoints: ['src/js/compiler/worker.js'], format: 'iife' });
const id = hash(worker, packFiles.tools, packFiles.library);
const define = {
  __VERSION__: JSON.stringify(version), __BUILD__: JSON.stringify(id),
  __SIZES__: JSON.stringify(Object.fromEntries(Object.entries(packFiles).map(([n, d]) => [n, d.length]))),
};
const apps = {};                         // filled below, for bindweb-build.js
const virtual = {
  name: 'virtual',
  setup(b) {
    b.onResolve({ filter: /^virtual:/ }, (a) => ({ path: a.path, namespace: 'virtual' }));
    b.onLoad({ filter: /.*/, namespace: 'virtual' }, (a) => ({ contents: { worker, ...apps }[a.path.slice(8)] ?? '', loader: 'text' }));
  },
};
const options = { define, plugins: [virtual], loader: { '.css': 'text' } };
const banner = (what) => ({ js: `/* BindWeb ${version} (${id}) - ${what} - MIT license */` });
const main = await one({ ...options, entryPoints: ['src/js/main.js'], format: 'iife', banner: banner('Nim in your HTML') });
console.log('bindweb.js'.padEnd(34), kb(out('bindweb.js', main)), `(${kb(gzipSync(main).length)} compressed)`);
for (const [name, entry] of [['bindweb-app.js', 'src/js/app.js'], ['bindweb-app-terminal.js', 'src/js/app-full.js']]) {
  const app = await one({ ...options, entryPoints: [entry], format: 'iife', banner: banner('runs built pages') });
  apps[name.replace(/^bindweb-|\.js$/g, '')] = app;
  console.log(name.padEnd(34), kb(out(name, app)), `(${kb(gzipSync(app).length)} compressed)`);
}
const builder = await one({ ...options, entryPoints: ['src/js/build-in-page.js'], format: 'iife', banner: banner('builds finished pages') });
console.log('bindweb-build.js'.padEnd(34), kb(out('bindweb-build.js', builder)), `(${kb(gzipSync(builder).length)} compressed)`);
const cli = await one({
  ...options, entryPoints: ['src/cli/main.js'], format: 'esm', platform: 'node', target: ['node18'],
  loader: { ...options.loader, '.html': 'text', '.nim': 'text' },
  banner: { js: `#!/usr/bin/env node\n${banner('command line').js}` },
});
console.log('cli.mjs'.padEnd(34), kb(out('cli.mjs', cli)));

// For pages opened from a file: there a script may be loaded, but nothing can be
// fetched, so the packs travel inside scripts.
const packed = Object.entries(packFiles).map(([n, d]) => `(globalThis.bindwebPacks??={}).${n}="${d.toString('base64')}";`).join('\n');
out('toolchain/packs.js', packed);
console.log('bindweb.standalone.js'.padEnd(34), kb(out('bindweb.standalone.js', `${packed}\n${main}`)));
out('build.json', JSON.stringify({ version, build: id }, null, 2) + '\n');
mkdirSync(join(dist, 'licenses'), { recursive: true });
out('LICENSE', read('LICENSE'));
for (const f of readdirSync(join(ROOT, 'licenses'))) out(`licenses/${f}`, read(`licenses/${f}`));
