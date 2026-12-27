// sources.js - collects the Nim files a program needs: its scripts, the modules
// they import from the same folder, files and packages from the settings.
// The browser and the command line both use it; they only fetch differently.

import { localImports } from './program.js';

const folder = (path) => path.slice(0, path.lastIndexOf('/') + 1);
const isNim = (path) => /\.nim$/.test(path);
const decoder = new TextDecoder();

/** Placeholders like "{FROM}/a.nim" in the files setting. */
function expand(files) {
  const names = Object.keys(files).filter((k) => /^\{[^}]+\}$/.test(k));
  const fill = (s) => { for (let i = 0; i < 9 && s.includes('{'); i++) for (const n of names) s = s.split(n).join(files[n]); return s; };
  return Object.entries(files).filter(([k]) => !names.includes(k)).map(([from, to]) => [fill(from), fill(to)]);
}

/**
 * @param {{scripts: {path: string, code: string, base: string}[], config: object, base: string,
 *   get: (url: string, options?: {optional?: boolean}) => Promise<Uint8Array|null>, resolve: (path: string, base: string) => string}} job
 * @returns {Promise<{nim: Record<string, string>, data: Map<string, Uint8Array>, flags: string[], from: Map<string, string>}>}
 *   from: the address every data file came from
 */
export async function collect({ scripts, config, base, get, resolve }) {
  const nim = {}, data = new Map(), flags = [], origin = new Map();

  for (const [from, to] of expand(config.files ?? {})) {
    const name = from.split(/[?#]/)[0].split('/').pop();
    let target = to || name;
    if (target.endsWith('/')) target += name;
    target = target.replace(/^\.?\//, '');
    const address = resolve(from, base), bytes = await get(address);
    if (isNim(target)) { nim[`/app/${target}`] = decoder.decode(bytes); continue; }
    data.set(`/${target}`, bytes);
    origin.set(`/${target}`, address);
  }
  for (const name of config.packages ?? []) {
    const p = await loadPackage(name, get);
    for (const [path, text] of Object.entries(p.files)) nim[path] = text;
    flags.push(`--path:${p.path}`);
  }

  // `import helpers` finds helpers.nim beside the script, without any settings.
  const queue = scripts.map((s) => ({ code: s.code, dir: folder(s.path), url: s.base }));
  for (const [path, code] of Object.entries(nim)) if (path.startsWith('/app/')) queue.push({ code, dir: folder(path), url: resolve(folder(path).slice(5) || './', base) });
  const asked = new Set(scripts.map((s) => s.path));
  while (queue.length) {
    const { code, dir, url } = queue.shift();
    await Promise.all(localImports(code).map(async (name) => {
      const file = isNim(name) ? name : `${name}.nim`;
      const path = new URL(file, `file://${dir}`).pathname;
      if (asked.has(path) || nim[path] != null || STANDARD.has(name) || Object.keys(nim).some((p) => p.startsWith('/lib/') && p.endsWith(`/${file}`))) return;
      asked.add(path);
      const from = resolve(file, url);
      const bytes = await get(from, { optional: true });
      if (!bytes) return;                 // the compiler explains it better
      nim[path] = decoder.decode(bytes);
      queue.push({ code: nim[path], dir: folder(path), url: from });
    }));
  }
  return { nim, data, flags, from: origin };
}

// Old code writes `import strutils`; that is never a file of the page.
const STANDARD = new Set(('algorithm assertions base64 bitops colors complex cookies critbits deques editdistance encodings endians enumerate hashes heapqueue htmlgen '
  + 'htmlparser intsets json lists logging macros marshal math md5 mimetypes monotimes oids options os packedsets parsecfg parsecsv parsejson parseopt parsesql parseutils parsexml '
  + 'pegs random rationals ropes sequtils sets setutils sha1 stats streams strformat strmisc strscans strtabs strutils sugar syncio tables terminal times typeinfo typetraits unicode unittest uri '
  + 'with wordwrap wrapnils xmlparser xmltree httpclient net asyncdispatch asyncnet asynchttpserver osproc re nre threadpool locks dom jsffi asyncjs browsers').split(' '));

/**
 * A Nim package from GitHub, through the jsDelivr network (it allows any page
 * to read it). Names: "user/repo", "user/repo@1.2.0", or the full address.
 */
async function loadPackage(name, get) {
  const m = /^(?:https?:\/\/)?(?:github\.com\/|gh:)?([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[@#]([\w./-]+))?$/.exec(name.trim());
  if (!m) throw new Error(`The package "${name}" must look like "user/repo" or "user/repo@version", from GitHub.`);
  const [, user, repo, version] = m;
  const id = `${user}/${repo}${version ? `@${version}` : ''}`;
  const read = async (url) => { const b = await get(url, { optional: true }); return b && decoder.decode(b); };
  const list = await read(`https://data.jsdelivr.com/v1/packages/gh/${id}?structure=flat`);
  if (!list) throw new Error(`The package "${name}" was not found on GitHub (through jsDelivr). Check the name and the version.`);
  let files = JSON.parse(list).files?.map((f) => f.name) ?? [];
  if (JSON.parse(list).versions && !files.length) throw new Error(`The package "${name}" needs a version, for example "${user}/${repo}@${JSON.parse(list).versions[0]?.version ?? '1.0.0'}".`);
  const cdn = `https://cdn.jsdelivr.net/gh/${id}`;
  const info = files.find((f) => /^\/[^/]+\.nimble$/.test(f));
  const src = info ? /^\s*srcDir\s*=\s*"([^"]*)"/m.exec((await read(cdn + info)) ?? '')?.[1] ?? '' : '';
  const start = src ? `/${src.replace(/^\.?\/|\/$/g, '')}/` : '/';
  files = files.filter((f) => isNim(f) && f.startsWith(start) && !/^\/(tests?|examples?|benchmarks?|docs?|tools)\//.test(f));
  if (files.length > 400) throw new Error(`The package "${name}" has ${files.length} Nim files; that is more than a page should load.`);
  const path = `/lib/${repo}`, out = {};
  await Promise.all(files.map(async (f) => { const text = await read(cdn + f); if (text != null) out[`${path}/${f.slice(start.length)}`] = text; }));
  return { files: out, path };
}
