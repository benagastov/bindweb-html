// BindWeb from a CDN, and in the frames of other people's playgrounds. The CDN
// is played by dist/, with the addresses and headers of the real ones.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { folderOf, isLoader } from '../../src/js/loader.js';
import { mimeOf } from '../../src/js/mime.js';
import { serve } from '../../src/cli/serve.js';

export const setup = { own: true };
const root = new URL('../../', import.meta.url).pathname;
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const NPM = 'https://cdn.jsdelivr.net/npm/bindweb', GH = 'https://cdn.jsdelivr.net/gh/benagastov/bindweb-html';

/** Answers like jsDelivr and unpkg; remembers what was asked for. */
async function cdn(context) {
  const asked = [];
  const send = (route, file) => route.fulfill({ body: readFileSync(join(root, 'dist', file)), headers: { 'content-type': mimeOf(file), 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' } });
  await context.route(/^https:\/\/(cdn\.jsdelivr\.net|unpkg\.com)\//, (route) => {
    const url = new URL(route.request().url());
    asked.push(url.host + url.pathname);
    const [, name, file] = /^\/(?:npm\/)?(bindweb(?:@[^/]+)?|gh\/benagastov\/bindweb-html(?:@[^/]+)?)(?:\/(.*))?$/.exec(url.pathname) ?? [];
    if (!name) return route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } });
    if (!file) return send(route, 'bindweb.js');               // unpkg redirects, but the script tag keeps its address
    const path = file.replace(/^dist\//, '');
    return file.startsWith('dist/') && existsSync(join(root, 'dist', path)) ? send(route, path) : route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } });
  });
  return asked;
}
const body = '<main nim-app><button nim-click="n += 1">Clicked {{ n }}</button></main>\n<script type="nim">\nimport bindweb\nvar n = 0\nremember n\n</script>';
const pageWith = (src) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>x</title><script src="${src}"></script></head><body>${body}</body></html>`;
const click = async (frame) => { await frame.locator('main button').waitFor(); await frame.locator('main:not([inert]) button').click({ timeout: 60000 }); await frame.locator('button:has-text("Clicked 1")').waitFor({ timeout: 5000 }); };

const show = async (context, url, html) => { await context.route('https://example.org/**', (r) => (new URL(r.request().url()).pathname === '/' ? r.fulfill({ body: html, contentType: 'text/html' }) : r.fulfill({ status: 404 }))); const page = await context.newPage(); await page.goto(url); return page; };

export default [
  {
    name: 'addresses',
    check: async (t) => {
      const exact = `${NPM}@${version}/dist/`;
      for (const [src, loader, folder] of [
        [NPM, true, exact], [`${NPM}@0.1`, true, exact], [`${NPM}@latest`, true, exact], [`${NPM}@0.1.0/dist/bindweb.js`, true, exact], [`${NPM}@0.1/dist/bindweb.standalone.js?x=1`, true, exact],
        ['https://unpkg.com/bindweb@0.1', true, `https://unpkg.com/bindweb@${version}/dist/`],
        [`${GH}@0.1/dist/bindweb.js`, true, `${GH}@${version}/dist/`], [`${GH}@v0.1.0/dist/bindweb.js`, true, `${GH}@${version}/dist/`], [`${GH}/dist/bindweb.js`, true, `${GH}@${version}/dist/`],
        [`${GH}@main/dist/bindweb.js`, true, `${GH}@main/dist/`], [`${GH}@0a1b2c3d/dist/bindweb.js`, true, `${GH}@0a1b2c3d/dist/`],
        ['https://a.org/x/bindweb/bindweb.js?v=2', true, 'https://a.org/x/bindweb/'], ['file:///home/a/bindweb/bindweb.js', true, 'file:///home/a/bindweb/'],
        ['https://cdn.jsdelivr.net/npm/bindweb-other@1/index.js', false, null], ['https://cdn.jsdelivr.net/npm/bindweb@0.1/dist/bindweb-app.js', false, null], ['bindweb/bindweb-app.js', false, null], ['https://a.org/bindweb', false, null],
      ]) { t.equal(isLoader(src), loader, `isLoader ${src}`); if (folder) t.equal(folderOf(src, version), folder, `folderOf ${src}`); }
    },
  },
  ...[['one line from jsDelivr', `${NPM}@0.1`, `cdn.jsdelivr.net/npm/bindweb@${version}/dist/toolchain/`], ['one line from unpkg', 'https://unpkg.com/bindweb', `unpkg.com/bindweb@${version}/dist/toolchain/`], ['from GitHub through jsDelivr', `${GH}@0.1/dist/bindweb.js`, `cdn.jsdelivr.net/gh/benagastov/bindweb-html@${version}/dist/toolchain/`]].map(([name, src, folder]) => ({
    name,
    check: async (t) => {
      const context = await t.browser.newContext(), asked = await cdn(context);
      const page = await show(context, 'https://example.org/', pageWith(src));
      await click(page);
      t.equal(asked.filter((a) => /pack/.test(a)).sort(), [`${folder}library.pack`, `${folder}tools.pack`], 'the compiler');
      await context.close();
    },
  })),
  {
    name: 'in the frame of a playground that shuts it off (no storage, no origin)',
    check: async (t) => {
      // Real servers here: requests of such frames cannot be intercepted.
      const other = await serve(join(root, 'dist')), inner = pageWith(`${other.url}/bindweb.js`).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
      const host = await serve(root, { routes: { '/frame': (req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<!doctype html><iframe sandbox="allow-scripts" srcdoc="${inner}" style="width:600px;height:300px"></iframe>`); } } });
      const context = await t.browser.newContext(), page = await context.newPage();
      await page.goto(`${host.url}/frame`);
      await click(page.frameLocator('iframe'));
      await context.close(); other.close(); host.close();
    },
  },
  {
    name: 'in a playground that writes the page with document.write',
    check: async (t) => {
      const context = await t.browser.newContext(); await cdn(context);
      const page = await show(context, 'https://example.org/', '<!doctype html><iframe style="width:600px;height:300px"></iframe>');
      await page.evaluate((html) => { const d = document.querySelector('iframe').contentDocument; d.open(); d.write(html); d.close(); }, pageWith(NPM));
      await click(page.frameLocator('iframe'));
      await context.close();
    },
  },
  {
    name: 'in a playground that adds the script to a finished page',
    check: async (t) => {
      const context = await t.browser.newContext(); await cdn(context);
      const page = await show(context, 'https://example.org/', `<!doctype html><title>x</title><body>${body}`);
      await page.waitForLoadState('load');
      await page.evaluate((src) => { const s = document.createElement('script'); s.src = src; document.body.append(s); }, NPM);
      await click(page);
      await context.close();
    },
  },
  {
    name: 'CodePen and JSFiddle get the page in the right fields',
    check: async (t) => {
      const context = await t.browser.newContext({ viewport: { width: 1200, height: 800 } }), sent = {};
      await context.route(/^https:\/\/(codepen\.io|jsfiddle\.net)\//, (r) => { sent[new URL(r.request().url()).host] = Object.fromEntries(new URLSearchParams(r.request().postData())); return r.fulfill({ body: 'ok', contentType: 'text/html' }); });
      const s = await serve(join(root, 'docs/site')), page = await context.newPage();
      await page.goto(`${s.url}/playground.html#example=counter`);
      await page.waitForFunction(() => document.querySelector('iframe')?.contentDocument?.documentElement?.dataset.bindweb === 'ready', null, { timeout: 60000 });
      for (const name of ['CodePen', 'JSFiddle']) {
        await page.click('#more summary');
        const [other] = await Promise.all([context.waitForEvent('page'), page.click(`#more button:has-text("${name}")`)]);
        await other.waitForLoadState(); await other.close();
        t.equal(await page.evaluate(() => document.getElementById('more').open), false, 'the menu is closed again');
      }
      const pen = JSON.parse(sent['codepen.io'].data), fiddle = sent['jsfiddle.net'];
      for (const [name, p] of [['CodePen', pen], ['JSFiddle', fiddle]]) {
        t.equal(p.title, 'Counter', `${name} title`);
        for (const k of ['html', 'css']) p[k] = p[k].replace(/\r\n/g, '\n');          // forms send line ends this way
        t.ok(/^<script src="https:\/\/cdn\.jsdelivr\.net\/[^"]*bindweb[^"]*"><\/script>\n<main nim-app[^>]*>/.test(p.html) && /<script type="nim">\s*\n\s*var count = 0/.test(p.html) && !/<style|<meta|<title/.test(p.html), `${name} html: ${p.html}`);
        t.ok(/^:root \{/.test(p.css) && /h1 \{/.test(p.css), `${name} css: ${p.css.slice(0, 80)}`);
      }
      // What arrives there runs there.
      const c2 = await t.browser.newContext(); await cdn(c2);
      const there = await show(c2, 'https://example.org/', `<!doctype html><style>${pen.css}</style><body>${pen.html}`);
      await there.locator('button:has-text("+")').click({ timeout: 60000 }); await there.locator('h1:has-text("1")').waitFor({ timeout: 5000 });
      await c2.close(); await context.close(); s.close();
    },
  },
  {
    name: 'only compile, for playgrounds of your own',
    check: async (t) => {
      const context = await t.browser.newContext(); await cdn(context);
      const page = await show(context, 'https://example.org/', `<!doctype html><script src="${NPM}"></script>`);
      await page.waitForFunction(() => globalThis.bindweb);
      const [good, bad] = await page.evaluate(async () => { const a = await bindweb.compile('echo 1'), b = await bindweb.compile('let price = 1\necho prise', { name: 'lesson' }); return [[a.ok, a.wasm.length > 1000, a.report], [b.ok, b.wasm, b.report.title, b.report.hint, b.report.place]]; });
      t.equal([good, bad], [[true, true, null], [false, null, 'Nim does not know the name `prise`.', 'Did you mean `price`?', 'lesson.nim, line 2']]);
      await context.close();
    },
  },
];
