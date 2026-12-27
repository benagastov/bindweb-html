// Builds the documentation: docs/pages/*.md -> docs/site/, a folder that works on
// any web server and from a disk. Run `node tools/build.mjs` first.
//   node tools/docs.mjs              everything
//   node tools/docs.mjs --shots      also new pictures of the examples (needs a browser)
//   OUT=folder CDN=https://... node tools/docs.mjs    another folder, another address for bindweb.js in the texts
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { Marked } from 'marked';
import { colour, highlight } from '../src/js/highlight.js';
import { attribute, elements, parseHtml } from '../src/js/html.js';
import { escapeAttribute, escapeText } from '../src/js/text.js';
import { ROOT, walk } from './toolchain-node.mjs';

const docs = join(ROOT, 'docs'), site = process.env.OUT ?? join(docs, 'site');
const { version, cdn } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')), CDN = process.env.CDN ?? cdn;
/** The texts name the short address at npm. A copy with another home says in package.json, or with CDN=, what to write instead. */
const addressed = (s) => s.replaceAll('https://cdn.jsdelivr.net/npm/bindweb@0.1', CDN);
const read = (p) => addressed(readFileSync(join(docs, p), 'utf8'));
const write = (p, data) => { const to = join(site, p); mkdirSync(join(to, '..'), { recursive: true }); writeFileSync(to, data, { mode: 0o644 }); };
const nav = JSON.parse(read('nav.json')), api = JSON.parse(read('data/api.json')), modules = JSON.parse(read('data/modules.json'));

// ---- pages -------------------------------------------------------------------------
const pages = new Map();
for (const group of nav) for (const id of group.pages) {
  const source = id === 'api' ? '---\ntitle: The library, name by name\nmenu: Library\nsummary: Everything that `import bindweb` gives you, from the comments in its source.\n---\n<!-- api -->' : read(`pages/${id}.md`);
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source);
  if (!m) throw new Error(`${id}.md needs a head with title and summary`);
  const head = Object.fromEntries(m[1].split('\n').map((l) => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
  pages.set(id, { id, ...head, menu: head.menu ?? head.title, text: m[2] });
}
const order = [...pages.keys()];
const href = (id) => (id === 'index' ? './' : `${id}.html`);

const slug = (s) => s.toLowerCase().replace(/<[^>]+>|`/g, '').replace(/&\w+;/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
const inline = (s) => s.replace(/`([^`]+)`/g, (_, c) => `<code>${escapeText(c)}</code>`);
const plain = (html) => html.replace(/<\/?(?:span|tt|code|a|b|i|em|strong|kbd|mark)\b[^>]*>/g, '').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** Every live example, for the tests. */
const live = [];
function render(page) {
  const toc = [], used = new Set();
  let count = 0;
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens);
        let id = slug(html); while (used.has(id)) id += '-2'; used.add(id);
        if (depth === 2 || depth === 3) toc.push([depth, id, html]);
        return depth === 1 ? '' : `<h${depth} id="${id}">${html}<a class="at" href="#${id}" aria-label="Link to this part">#</a></h${depth}>\n`;
      },
      code({ text, lang = '' }) {
        const [kind, ...rest] = lang.split(' ');
        if (rest.includes('run')) {
          const name = rest.find((r) => r.startsWith('name='))?.slice(5) ?? `${page.id}-${++count}.${kind === 'html' ? 'html' : 'nim'}`;
          live.push({ page: page.id, name, code: text, fails: rest.includes('fails'), network: rest.includes('network') });
          return `<bindweb-editor name="${name}"${rest.includes('auto') ? ' run' : ''}${rest.includes('side') ? ' side' : ''}><pre>${colour(text)}</pre></bindweb-editor>\n`;
        }
        const code = kind === 'nim' ? highlight(text) : kind === 'html' ? colour(text) : /^(sh|toml)$/.test(kind) ? text.split('\n').map((l) => { const i = l.search(/(^|\s)#/); return i < 0 ? escapeText(l) : `${escapeText(l.slice(0, i))}<span class="c">${escapeText(l.slice(i))}</span>`; }).join('\n') : escapeText(text);
        return `<pre class="code" tabindex="0">${code}</pre>\n`;
      },
      table(token) { const t = Marked.prototype.defaults?.renderer; void t; const row = (cells, tag) => `<tr>${cells.map((c) => `<${tag}>${this.parser.parseInline(c.tokens)}</${tag}>`).join('')}</tr>`; return `<div class="wide" tabindex="0"><table><thead>${row(token.header, 'th')}</thead><tbody>${token.rows.map((r) => row(r, 'td')).join('')}</tbody></table></div>\n`; },
      link({ href: to, tokens }) { return `<a href="${to.replace(/^([\w-]+)\.md/, (_, id) => href(id))}">${this.parser.parseInline(tokens)}</a>`; },
    },
  });
  let html = marked.parse(page.text);
  html = html.replace(/<!-- (\w+)(?: ([\w,]+))? -->/g, (all, what) => (PARTS[what] ? PARTS[what](toc) : all));
  return { html, toc };
}

// ---- parts that are made from data ---------------------------------------------------------
const TITLES = {
  dom: ['The page and its elements', 'elements'], events: ['Events and timers', 'events'], tags: ['Making elements', 'making'], live: ['Live views', 'ui'], show: ['Showing and asking', 'display'],
  aio: ['Waiting', 'waiting'], net: ['Servers', 'servers'], store: ['Keeping data', 'data'], js: ['JavaScript values', 'javascript'],
};
const tidy = (html) => html.replace(/<tt class="docutils literal">([\s\S]*?)<\/tt>/g, (_, c) => `<code>${c.replace(/<[^>]+>/g, '')}</code>`).replace(/<a class="reference[^"]*"[^>]*>([\s\S]*?)<\/a>/g, '$1').replace(/<pre class="listing">([\s\S]*?)<\/pre>/g, (_, c) => `<pre class="code">${highlight(plain(c.replace(/<br\s*\/?>|\n/g, '\u0001')).replace(/ ?\u0001 ?/g, '\n'))}</pre>`);
const PARTS = {
  api(toc) {
    return Object.entries(api).map(([m, { entries }]) => {
      const [title, guide] = TITLES[m];
      toc.push([2, m, title]);
      return `<h2 id="${m}">${title}<a class="at" href="#${m}">#</a></h2>\n<p>Module <code>bindweb/${m}</code>. The guide: <a href="${href(guide)}">${pages.get(guide).title}</a>.</p>\n${entries.map((e) => {
        const id = `${m}-${slug(e.name) || [...e.name].map((c) => c.charCodeAt(0).toString(16)).join('')}`;
        return `<div class="entry" id="${id}"><h3>${escapeText(e.name)}</h3><pre>${e.code.map(highlight).join('\n')}</pre>${e.about.map((a) => (a.includes('<p>') || /^<(pre|ul)/.test(a) ? tidy(a) : `<p>${tidy(inline(a))}</p>`)).join('')}</div>`;
      }).join('\n')}`;
    }).join('\n');
  },
  modules() {
    const ok = Object.entries(modules).filter(([, v]) => v).map(([k]) => k);
    return `<ul class="modules">${ok.map((m) => `<li><code>std/${m}</code></li>`).join('')}</ul>`;
  },
  examples() { return gallery(); },
  sizes() {
    const kb = (f) => Math.round(readFileSync(join(ROOT, 'dist', f)).length / 1024).toLocaleString('en');
    const rows = [['bindweb.js', 'for every page with Nim in it'], ['toolchain/tools.pack', 'the compilers; loaded by the browser when a page has to be compiled'], ['toolchain/library.pack', 'Nim\'s standard library and BindWeb\'s'], ['toolchain/packs.js', 'the same two once more, for pages opened from a disk'], ['bindweb.standalone.js', 'everything above in one file'], ['bindweb-build.js', 'makes finished pages in the browser; loaded when asked for'], ['bindweb-app.js', 'runs finished pages'], ['cli.mjs', 'the command line tool']];
    return `<div class="wide"><table><thead><tr><th>File</th><th>Size</th><th>What for</th></tr></thead><tbody>${rows.map(([f, w]) => `<tr><td><code>${f}</code></td><td>${kb(f)} KB</td><td>${w}</td></tr>`).join('')}</tbody></table></div>`;
  },
};

// ---- examples ---------------------------------------------------------------------------------------
const ORDER = 'counter buttons todo timer temperature tictactoe calculator words chart table weather expenses cards clock snake life rotate mouse drawing mandelbrot sorting guess camera hash confetti'.split(' ');
const examples = ORDER.map((id) => {
  const html = readFileSync(join(ROOT, `examples/${id}.html`), 'utf8'), all = [...elements(parseHtml(html))];
  return { id, html, title: all.find((e) => e.localName === 'title').textContent, about: attribute(all.find((e) => e.localName === 'meta' && attribute(e, 'name') === 'description'), 'content') };
});
const missing = readdirSync(join(ROOT, 'examples')).filter((f) => f.endsWith('.html') && !ORDER.includes(f.slice(0, -5)));
if (missing.length) throw new Error(`examples that the gallery does not know: ${missing}`);
const gallery = () => `<ul class="gallery">${examples.map((e) => `<li><a href="examples/${e.id}.html" tabindex="-1"><img src="examples/${e.id}.png" alt="" loading="lazy" width="640" height="560"></a><h2>${e.title}</h2><p>${e.about}</p><small><a href="examples/${e.id}.html">Open</a> <a href="playground.html#example=${e.id}">See the code</a></small></li>`).join('\n')}</ul>`;

// ---- the frame around every page -----------------------------------------------------------------------
const LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#0b6e5a"/><path d="M6 12.5 10.5 16 16 9l5.500 7L26 12.500 24 23H8Z" fill="#ffd84d"/></svg>';
const side = (current) => nav.map((g) => `<h2>${g.title}</h2><ul>${g.pages.map((id) => `<li><a href="${href(id)}"${id === current ? ' aria-current="page"' : ''}>${inline(pages.get(id).menu)}</a></li>`).join('')}</ul>`).join('');
const top = () => `<a class="skip" href="#text">To the text</a>
<header class="top"><a class="brand" href="./">${LOGO} BindWeb</a>
<div class="search" role="search"><input type="search" placeholder="Search" aria-label="Search the documentation" autocomplete="off"><ul class="results"></ul></div>
<nav><a href="start.html">Guide</a><a href="examples.html">Examples</a><a href="playground.html">Playground</a><a href="api.html">Reference</a></nav>
<details class="menu"><summary>Menu</summary><div class="side"><ul><li><a href="examples.html">Examples</a></li><li><a href="playground.html">Playground</a></li></ul>${side('')}</div></details></header>`;
const shell = ({ title, summary = '', kind = '', body, head = '', loader = true }) => `<!doctype html>
<html lang="en" data-root="./">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeText(title)}</title>
<meta name="description" content="${escapeAttribute(summary.replace(/`/g, ''))}">
<link rel="icon" href="assets/icon.svg">
<link rel="stylesheet" href="assets/site.css">
${loader ? '<script src="bindweb/bindweb.js" defer></script>\n' : ''}${head}</head>
<body${kind ? ` class="${kind}"` : ''}>
${top()}
${body}
<script src="assets/site.js"></script>
</body>
</html>
`;

const search = [];
for (const [i, id] of order.entries()) {
  const page = pages.get(id), { html, toc } = render(page);
  const [before, after] = [pages.get(order[i - 1]), pages.get(order[i + 1])];
  const front = id === 'index';
  const steps = `<nav class="step" aria-label="Next pages">${before ? `<a href="${href(before.id)}"><small>Before</small>${inline(before.menu)}</a>` : ''}${after ? `<a href="${href(after.id)}"><small>Next</small>${inline(after.menu)}</a>` : ''}</nav>`;
  const article = `<article id="text"><h1>${inline(page.title)}</h1><p class="lead">${inline(page.summary)}</p>\n${html}\n${steps}</article>`;
  const list = toc.length > 1 && !front ? `<aside class="toc" aria-label="On this page">${toc.map(([d, s, t]) => `<a class="l${d}" href="#${s}">${t.replace(/<a [\s\S]*?<\/a>/g, '')}</a>`).join('')}</aside>` : '<span></span>';
  write(front ? 'index.html' : `${id}.html`, shell({
    title: front ? 'BindWeb for HTML: web apps in Nim' : `${page.menu.replace(/`/g, '')} - BindWeb`, summary: page.summary, kind: front ? 'front' : '',
    body: front ? `<main class="body">${article}</main>` : `<div class="frame"><nav class="side" aria-label="All pages">${side(id)}</nav><main class="body">${article}${list}</main></div>`,
  }));
  // One entry per part of a page.
  const parts = html.split(/(?=<h[23] id=)|(?=<div class="entry")/);
  for (const part of parts) {
    const h = /^<h[23] id="([^"]+)">([\s\S]*?)<a class="at"/.exec(part) ?? /^<div class="entry" id="([^"]+)"><h3>([\s\S]*?)<\/h3>/.exec(part);
    const text = plain(h ? part.slice(h[0].length) : `${page.summary} ${part}`).replace(/^# /, '').slice(0, 420);
    search.push([`${href(id)}${h ? `#${h[1]}` : ''}`, page.menu.replace(/`/g, ''), h ? plain(h[2]) : page.menu.replace(/`/g, ''), text]);
  }
}
write('examples.html', shell({ title: 'Examples - BindWeb', summary: 'Small, complete pages to learn from and to start with.', loader: false,
  body: `<div class="frame"><nav class="side" aria-label="All pages">${side('')}</nav><main class="body" style="display:block"><article id="text"><h1>Examples</h1><p class="lead">Small, complete pages. Each one is a single HTML file: copy it, change it, keep it.</p>${gallery()}</article></main></div>` }));
search.push(['examples.html', 'Examples', 'Examples', examples.map((e) => e.title).join(', ')], ['playground.html', 'Playground', 'Playground', 'Write and run a page here, share it, download it.'], ...examples.map((e) => [`examples/${e.id}.html`, 'Example', e.title, e.about]));
write('assets/search.js', `searchIndex=${JSON.stringify(search)};\n`);

// ---- playground ------------------------------------------------------------------------------------------
write('playground.html', read('theme/playground.html').replace('<!-- top -->', top()).replaceAll('VERSION', version));
write('assets/examples.js', `bindwebExamples=${JSON.stringify(Object.fromEntries(examples.map((e) => [e.id, { title: e.title, code: e.html.replace('../dist/bindweb.js', CDN) }]))).replace(/<\/(script)/gi, '<\\/$1')};\n`);

// ---- files that are only copied ------------------------------------------------------------------------------
write('assets/site.css', read('theme/site.css'));
write('assets/site.js', read('theme/site.js'));
write('assets/icon.svg', LOGO.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
for (const e of examples) write(`examples/${e.id}.html`, e.html.replace('../dist/bindweb.js', '../bindweb/bindweb.js'));
if (process.argv.includes('--shots')) await (await import('./shots.mjs')).shots();
for (const e of examples) if (existsSync(join(docs, `shots/${e.id}.png`))) cpSync(join(docs, `shots/${e.id}.png`), join(site, `examples/${e.id}.png`)); else console.warn(`no picture of ${e.id} (node tools/docs.mjs --shots)`);
const dist = walk(join(ROOT, 'dist'));
for (const f of dist) if (!/standalone|cli\.mjs/.test(f)) { mkdirSync(join(site, 'bindweb', f, '..'), { recursive: true }); cpSync(join(ROOT, 'dist', f), join(site, 'bindweb', f)); }

// ---- the download: dist/ as a zip file ----------------------------------------------------------------------------
write('bindweb.zip', zip(dist.filter((f) => !/standalone/.test(f)).map((f) => [`bindweb/${f}`, readFileSync(join(ROOT, 'dist', f))])));
function zip(files) {
  const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const parts = [], list = []; let at = 0;
  for (const [name, data] of files) {
    const packed = deflateRawSync(data, { level: 9 }), id = Buffer.from(name), head = Buffer.alloc(26);
    [[20, 0], [0x800, 2], [8, 4], [0, 6], [0x5c21, 8]].forEach(([v, o]) => head.writeUInt16LE(v, o));     // 1 January 2026
    head.writeUInt32LE(crc(data), 10); head.writeUInt32LE(packed.length, 14); head.writeUInt32LE(data.length, 18); head.writeUInt16LE(id.length, 22);
    const tail = Buffer.alloc(14); tail.writeUInt32LE(0o100644 * 65536, 6); tail.writeUInt32LE(at, 10);
    list.push(Buffer.from('PK\x01\x02\x14\x03', 'latin1'), head, tail, id);
    parts.push(Buffer.from('PK\x03\x04'), head, id, packed); at += 30 + id.length + packed.length;
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
}

// ---- for AI assistants -----------------------------------------------------------------------------------------------
const facts = read('pages/llms.md');
write('llms.txt', `${facts}\n\n## Pages\n\n${order.map((id) => `- [${pages.get(id).title}](${id === 'index' ? 'index' : id}.html): ${pages.get(id).summary}`).join('\n')}\n- [Everything in one text](llms-full.txt)\n`);
const listing = Object.entries(api).map(([m, { entries }]) => `### bindweb/${m}\n\n\`\`\`nim\n${entries.flatMap((e) => [...e.code, ...(e.about.length ? [`  ## ${plain(e.about.join(' ')).slice(0, 220)}`] : [])]).join('\n')}\n\`\`\``).join('\n\n');
write('llms-full.txt', `${facts}\n\n${order.filter((id) => !['api', 'index'].includes(id)).map((id) => `# ${pages.get(id).title}\n\n${pages.get(id).summary}\n\n${pages.get(id).text.replace(/<!-- modules -->/g, Object.entries(modules).filter(([, v]) => v).map(([k]) => k).join(', ')).replace(/<!-- \w+ -->/g, '').replace(/^(```\w+) .*$/gm, '$1').replace(/\]\((\w+)\.md/g, '](docs: $1').trim()}`).join('\n\n---\n\n')}\n\n---\n\n# Every name in the library\n\n${listing}\n\n---\n\n# Two complete pages\n\n\`\`\`html\n${examples.find((e) => e.id === 'todo').html}\`\`\`\n\n\`\`\`html\n${examples.find((e) => e.id === 'weather').html}\`\`\`\n`);
writeFileSync(join(docs, 'data/live.json'), `${JSON.stringify(live, null, 1)}\n`);
console.log(`${order.length + 2} pages, ${live.length} live examples, ${search.length} search entries`);
