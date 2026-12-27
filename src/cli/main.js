// bindweb - the command line. One file, needs Node 18 or newer and the
// toolchain folder beside it. It does not need Nim or a C compiler.

import { spawnSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { buildPage, BuildError, hasNim } from '../js/builder.js';
import { open } from '../js/compiler/worker.js';
import { elements, parseHtml } from '../js/html.js';
import { Job, readScripts } from '../js/job.js';
import { dedent } from '../js/program.js';
import { forgotten } from '../js/templates.js';
import { serve, walk } from './serve.js';
import startHtml from './start/index.html';
import startNim from './start/main.nim';
import startCss from './start/style.css';

const HERE = dirname(fileURLToPath(import.meta.url));
const HELP = `BindWeb ${__VERSION__} - Nim in your HTML

  bindweb new <folder>              make a small app to start from
  bindweb serve [folder]            show it in the browser, reload on every change
  bindweb check [folder|page|.nim]  compile without writing anything, show mistakes
  bindweb build [folder|page]       make pages that need no compiler

serve
  --port 8000                       another port
  --host 0.0.0.0                    let phones in the same network open it
build
  -o, --out build                   folder for the result
  --single                          one HTML file with everything inside
  --debug                           keep line numbers for error messages
  --wasm-opt                        make it smaller with Binaryen's wasm-opt, if you have it
check
  --json                            for programs and AI agents
`;

const colours = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (n) => (s) => (colours ? `\x1b[${n}m${s}\x1b[0m` : s);
const bold = paint(1), red = paint(31), green = paint(32), dim = paint(2);
const say = (...a) => console.log(...a);
const kb = (n) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);
class Stop extends Error {}
const stop = (message) => { throw new Stop(message); };

// ---- arguments --------------------------------------------------------------------
const FLAGS = { port: 'value', host: 'value', out: 'value', single: 'flag', debug: 'flag', 'wasm-opt': 'flag', json: 'flag', help: 'flag', version: 'flag' };
const SHORT = { o: 'out', p: 'port', h: 'help', v: 'version' };
function parse(argv) {
  const words = [], options = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--?([\w-]+)(?:=(.*))?$/.exec(argv[i]);
    if (!m) { words.push(argv[i]); continue; }
    const name = SHORT[m[1]] ?? m[1], kind = FLAGS[name];
    if (!kind) stop(`There is no option ${argv[i]}. "bindweb help" lists them.`);
    options[name] = kind === 'flag' ? true : m[2] ?? argv[++i] ?? stop(`${argv[i - 1]} needs a value.`);
  }
  return { words, options };
}

// ---- compiler ------------------------------------------------------------------------
// It runs in a thread, because only a thread can have a larger stack. Older
// versions of Node need 2 MB of it.
let thread = null, count = 0;
const jobs = new Map();
function compile(input) {
  for (const name of ['tools', 'library']) if (!existsSync(join(HERE, 'toolchain', `${name}.pack`))) stop(`The compiler is missing: ${join(HERE, 'toolchain')}. Keep this folder next to cli.mjs.`);
  if (!thread) {
    thread = new Worker(fileURLToPath(import.meta.url), { resourceLimits: { stackSizeMb: 16, maxOldGenerationSizeMb: 2048 } });
    thread.on('message', ({ id, result, error }) => { const job = jobs.get(id); jobs.delete(id); if (error) job.no(new Error(error)); else job.ok(result); if (!jobs.size) thread.unref(); });
    thread.on('error', (e) => { for (const job of jobs.values()) job.no(e); jobs.clear(); });
  }
  thread.ref();
  return new Promise((ok, no) => { jobs.set(++count, { ok, no }); thread.postMessage({ id: count, input }); });
}
async function work() {
  const pack = (name) => new Uint8Array(readFileSync(join(HERE, 'toolchain', `${name}.pack`)));
  let ready = null;
  parentPort.on('message', async ({ id, input }) => {
    try { parentPort.postMessage({ id, result: await (await (ready ??= open({ tools: pack('tools'), library: pack('library') }))).compile(input) }); } catch (e) { parentPort.postMessage({ id, error: String(e?.message ?? e) }); }
  });
}

/** Reads file: addresses from the disk and the rest from the network. */
async function get(address, { optional = false } = {}) {
  if (address.startsWith('file:')) {
    const path = fileURLToPath(address.split(/[?#]/)[0]);
    if (existsSync(path) && statSync(path).isFile()) return new Uint8Array(readFileSync(path));
    if (optional) return null;
    throw new Error(`The file ${relative(process.cwd(), path)} does not exist.`);
  }
  let r;
  try { r = await fetch(address); } catch (e) { if (optional) return null; throw new Error(`${address} could not be loaded (${e.cause?.message ?? e.message}).`); }
  if (!r.ok) { if (optional) return null; throw new Error(`${address} could not be loaded: the server answered ${r.status}.`); }
  return new Uint8Array(await r.arrayBuffer());
}

/** The error box, for a terminal. */
function report(e) {
  say(`\n${red(e.place || 'Error')}${e.place || e.title ? ': ' : ''}${bold(e.title.replace(/`/g, ''))}`);
  if (e.hint) say(`  ${e.hint.replace(/`/g, '')}`);
  for (const l of e.frame ?? []) say(`  ${l.hit ? red('>') : ' '} ${dim(String(l.n).padStart(4))}  ${l.text}`);
  const details = (e.details ?? '').trim();
  if (details && !details.split('\n').every((l) => e.title.includes(l))) say(dim(details.split('\n').slice(0, 12).map((l) => `    ${l}`).join('\n')));
}

// ---- commands ----------------------------------------------------------------------------
const TOOLCHAIN = ['bindweb.js', 'toolchain/tools.pack', 'toolchain/library.pack'];
/** Folders with a copy of BindWeb: pages need them while writing, not afterwards. */
const isToolchain = (root) => (path) => existsSync(join(root, path, 'bindweb.js')) && existsSync(join(root, path, 'toolchain'));

function create([folder]) {
  if (!folder) stop('Which folder? For example: bindweb new my-app');
  const root = resolve(folder);
  if (existsSync(root) && walk(root).length) stop(`${folder} exists already and is not empty.`);
  const title = basename(root).replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
  mkdirSync(join(root, 'bindweb/toolchain'), { recursive: true });
  writeFileSync(join(root, 'index.html'), startHtml.replace(/NAME/g, title.replace(/&/g, '&amp;').replace(/</g, '&lt;')));
  writeFileSync(join(root, 'main.nim'), startNim);
  writeFileSync(join(root, 'style.css'), startCss);
  for (const f of TOOLCHAIN) copyFileSync(join(HERE, f), join(root, 'bindweb', f));
  say(`${green('Made')} ${folder}: index.html, main.nim, style.css, and bindweb/ (the compiler for the browser)\n\nNext:\n  ${runName()} serve ${folder}`);
}
/** How this program was started, to repeat it in messages. */
const runName = () => {
  if (!process.argv[1]?.endsWith('.mjs')) return 'bindweb';
  const near = relative(process.cwd(), process.argv[1]);
  return `node ${near.startsWith('..') ? process.argv[1] : near}`;
};

async function show([folder = '.'], { port = '8000', host = '127.0.0.1' }) {
  const root = resolve(folder);
  if (!existsSync(root)) stop(`${folder} does not exist.`);
  const dir = statSync(root).isDirectory() ? root : dirname(root), file = dir === root ? '' : basename(root);
  let at = null;
  for (let p = Number(port); !at; p++) {
    try { at = await serve(dir, { port: p, host, live: true, onChange: (files) => say(dim(`changed: ${files.slice(0, 3).join(', ') || 'a file is gone'}`)) }); } catch (e) {
      if (e.code !== 'EADDRINUSE' || p > Number(port) + 20) stop(`The server cannot start: ${e.message}`);
    }
  }
  say(`${bold(`${at.url}/${file}`)}\nPages reload when a file in ${folder} changes. Ctrl+C ends the server.`);
  if (host === '0.0.0.0') {
    const { networkInterfaces } = await import('node:os');
    for (const a of Object.values(networkInterfaces()).flat()) if (a.family === 'IPv4' && !a.internal) say(`In your network: http://${a.address}:${at.server.address().port}/${file}`);
  }
  await new Promise(() => {});
}

/** Pages (and Nim files) that a word on the command line means. */
function inputs(word, out = null) {
  const path = resolve(word ?? '.');
  if (!existsSync(path)) stop(`${word} does not exist.`);
  if (!statSync(path).isDirectory()) return { root: dirname(path), files: [basename(path)], one: true };
  const known = isToolchain(path);
  return { root: path, files: walk(path, (p) => known(p) || (out && resolve(path, p) === out)), one: false };
}
const isPage = (f) => /\.html?$/.test(f);

async function check([word], { json }) {
  const { root, files, one } = inputs(word);
  const problems = [];
  let count = 0;
  const examine = async (name, jobs) => {
    count++;
    try {
      for (const job of await jobs()) {
        if (job.problem) throw job.problem;
        await job.prepare({ get, base: pathToFileURL(join(root, name)).href });
        const r = await compile(job.input);
        if (!r.ok) { problems.push({ file: name, ...job.explain(r) }); if (!json) report(problems[problems.length - 1]); return; }
      }
      if (!json) say(`${green('ok')}  ${name}`);
    } catch (e) {
      if (e instanceof Stop) throw e;
      problems.push({ file: name, title: e.message, hint: '', place: name, frame: [], details: '', ...(e.at != null ? new Job({ scripts: [], html: readFileSync(join(root, name), 'utf8'), label: name }).htmlPlace(e.at) : {}) });
      if (!json) report(problems[problems.length - 1]);
    }
  };
  for (const name of files) {
    const path = join(root, name), base = pathToFileURL(path).href;
    if (one && /\.nim$/.test(name)) {
      await examine(name, () => [new Job({ scripts: [{ url: null, base, code: dedent(readFileSync(path, 'utf8')), path: `/app/${name}`, label: name }] })]);
    } else if (isPage(name)) {
      const html = readFileSync(path, 'utf8');
      if (!hasNim(html)) { if (one) stop(`${name} has no <script type="nim">.`); continue; }
      await examine(name, async () => {
        const doc = parseHtml(html), all = [...elements(doc)];
        const type = (el) => (el.localName === 'script' ? el.getAttribute('type') : null);
        const { programs } = await readScripts({ elements: all.filter((el) => /^(text\/)?nim$/.test(type(el) ?? '')), settings: all.filter((el) => type(el) === 'nim-config'), base, get, label: name });
        const lost = forgotten(doc);
        if (lost) throw new Error(`${lost} is only a text here: put nim-app on an element around it, like <main nim-app>.`);
        return programs.map((p, i) => {
          for (const s of p.scripts) if (!s.url) s.firstLine = html.slice(0, s.el.openEnd).split('\n').length - 1;
          return Object.assign(new Job({ ...p, root: i ? null : doc, html, label: name }), { problem: p.problem });
        });
      });
    }
  }
  if (!count) stop(`There are no pages with <script type="nim"> in ${word ?? 'this folder'}.`);
  if (json) {
    say(JSON.stringify({ ok: !problems.length, checked: count, problems: problems.map((p) => ({ file: p.file, place: p.place, line: p.frame?.find((l) => l.hit)?.n ?? null, column: p.frame?.find((l) => l.hit)?.from || null, title: p.title, hint: p.hint, details: p.details })) }, null, 2));
  } else if (problems.length) say(red(`\n${problems.length} of ${count} ${count === 1 ? 'page has' : 'pages have'} a mistake.`));
  return problems.length ? 1 : 0;
}

/** Make a program smaller with an installed wasm-opt. */
function wasmOpt(wasm) {
  const dir = mkdtempSync(join(tmpdir(), 'bindweb-'));
  try {
    writeFileSync(join(dir, 'in.wasm'), wasm);
    const r = spawnSync('wasm-opt', [join(dir, 'in.wasm'), '-Oz', '--enable-bulk-memory', '--enable-nontrapping-float-to-int', '--enable-sign-ext', '--enable-mutable-globals', '-o', join(dir, 'out.wasm')], { encoding: 'utf8' });
    if (r.error) stop('wasm-opt is not installed. It is part of Binaryen (https://github.com/WebAssembly/binaryen).');
    if (r.status !== 0) stop(`wasm-opt failed: ${r.stderr.slice(0, 400)}`);
    return new Uint8Array(readFileSync(join(dir, 'out.wasm')));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

async function build([word], { out = 'build', single, debug, 'wasm-opt': optimize }) {
  const target = resolve(out);
  const { root, files, one } = inputs(word, target);
  if (target === root) stop('The result needs its own folder: -o build');
  const runtime = async (terminal) => readFileSync(join(HERE, terminal ? 'bindweb-app-terminal.js' : 'bindweb-app.js'), 'utf8');
  const written = new Map(), inside = new Set();          // inside: files that ended up within a page
  const write = (name, data) => { const path = join(target, name); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, data); written.set(name, data.length); };
  let pages = 0, terminal = false;
  const plain = [], needed = new Set(), notes = new Set();
  const started = Date.now();

  for (const name of files) {
    if (!isPage(name)) { plain.push(name); continue; }
    const html = readFileSync(join(root, name), 'utf8');
    if (!hasNim(html)) { if (one) stop(`${name} has no <script type="nim">.`); plain.push(name); continue; }
    const depth = name.split('/').length - 1;
    const made = await buildPage({
      html, url: pathToFileURL(join(root, name)).href, label: name, single, mode: debug ? 'debug' : 'release', runtimeUrl: `${'../'.repeat(depth)}bindweb-app.js`,
      get: async (address, o) => { const bytes = await get(address, o); if (bytes && address.startsWith('file:')) inside.add(relative(root, fileURLToPath(address.split(/[?#]/)[0]))); return bytes; },
      compile, runtime, optimize: optimize ? wasmOpt : null,
    });
    pages++;
    terminal ||= made.terminal;
    write(name, made.html);
    for (const [f, data] of made.files) write(join(dirname(name), f), data);
    for (const address of made.uses) needed.add(relative(root, fileURLToPath(address)));
    for (const address of made.remote) notes.add(address);
    say(`${green('built')}  ${name}  ${dim(`program ${made.programs.map((p) => kb(p.wasm)).join(' + ')}${single ? `, page ${kb(Buffer.byteLength(made.html))}` : ''}`)}`);
  }
  if (!pages) stop(`There are no pages with <script type="nim"> in ${word ?? 'this folder'}.`);
  if (!single) write('bindweb-app.js', await runtime(terminal));

  // Everything else the pages use: styles, pictures, data.
  const source = (f) => /\.nim(ble)?$/.test(f) || (inside.has(f) && !needed.has(f) && /\.(toml|json)$/.test(f));
  if (one) for (const f of localFiles(readFileSync(join(root, files[0]), 'utf8'), pathToFileURL(join(root, files[0])).href, root)) needed.add(f);
  for (const f of one ? needed : single ? plain.filter((x) => !inside.has(x)) : plain) {
    if (source(f) || (single && inside.has(f)) || f.startsWith('..')) { if (f.startsWith('..')) notes.add(f); continue; }
    if (existsSync(join(root, f)) && statSync(join(root, f)).isFile()) write(f, readFileSync(join(root, f)));
  }
  say(`\n${bold(relative(process.cwd(), target) || '.')}: ${written.size} ${written.size === 1 ? 'file' : 'files'}, ${kb([...written.values()].reduce((a, b) => a + b, 0))}, in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  if (notes.size) say(`Loaded from elsewhere when the page runs: ${[...notes].join(', ')}`);
  say(single ? 'Open the page by double-click, send it, or put it on any web server.' : 'Copy the folder to any web server.');
  return 0;
}

/** Local files a page names in its HTML. */
function localFiles(html, base, root) {
  const out = new Set();
  for (const el of elements(parseHtml(html))) {
    if (el.localName === 'a' || /nim/.test(el.getAttribute('type') ?? '')) continue;
    for (const attr of ['src', 'href', 'poster']) {
      const link = el.getAttribute(attr);
      if (!link || /^(#|data:|[a-z]+:|\/\/)/.test(link) || link.includes('{{')) continue;
      const path = fileURLToPath(new URL(link, base).href.split(/[?#]/)[0]);
      if (!/bindweb(\.standalone)?\.js$/.test(path)) out.add(relative(root, path));
    }
  }
  return out;
}

globalThis.crypto ??= webcrypto;                         // Node 18
const COMMANDS = { new: create, serve: show, check, build, help: () => say(HELP), version: () => say(__VERSION__) };
if (!isMainThread) work();
else try {
  const { words, options } = parse(process.argv.slice(2));
  const [name = 'help', ...rest] = options.version ? ['version'] : options.help ? ['help'] : words;
  const command = COMMANDS[name] ?? stop(`There is no command "${name}". "bindweb help" lists them.`);
  process.exitCode = (await command(rest, options)) ?? 0;
} catch (e) {
  if (e instanceof BuildError) report(e.report); else if (e instanceof Stop) console.error(red(e.message)); else console.error(e);
  process.exitCode = 1;
}
