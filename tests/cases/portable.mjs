// The ways to carry BindWeb around: files without a server, one script with
// everything in it, another server, packages, several programs on a page.
import { cpSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { serve } from '../../src/cli/serve.js';
import { tempFolder } from '../temp.mjs';

const root = new URL('../..', import.meta.url).pathname;
const temp = tempFolder();
cpSync(join(root, 'dist'), join(temp, 'bindweb'), { recursive: true });
export const setup = { own: true };

const counter = (src, more = '') => `<!doctype html><html lang="en"><meta charset="utf-8"><title>x</title>
<script src="${src}"></script>${more}
<main nim-app><button nim-click="n += 1">Clicked {{ n }}</button></main>
<script type="nim">
import bindweb, std/strformat
var n = 0
echo fmt"{1.5:.2f}"
</script></html>`;
/** Open a page, click its button twice, tell what it says. */
async function use(t, address, { headers } = {}) {
  const context = await t.browser.newContext(headers), page = await context.newPage(), log = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location().url)) log.push(m.text()); });
  page.on('pageerror', (e) => log.push(e.message));
  await page.goto(address);
  await page.waitForFunction(() => document.documentElement.dataset.bindweb, null, { timeout: 60000 });
  const b = page.locator('main button').first();
  if (await b.count()) { await b.click(); await b.click(); }
  await page.waitForTimeout(50);
  const text = (await page.evaluate(() => document.body.innerText)).trim();
  const errors = await page.evaluate(() => [...document.querySelectorAll('bindweb-error')].map((e) => e.shadowRoot.textContent));
  await context.close();
  return { text, log, errors };
}

export default [
  {
    name: 'a page opened from a file',
    check: async (t) => {
      writeFileSync(join(temp, 'a.html'), counter('bindweb/bindweb.js'));
      const r = await use(t, `file://${temp}/a.html`);
      t.equal([r.text, r.errors], ['Clicked 2', []], 'page');
    },
  },
  {
    name: 'everything in one script',
    check: async (t) => {
      writeFileSync(join(temp, 'b.html'), counter('bindweb.standalone.js'));
      const s = await serve(temp, { routes: { '/bindweb.standalone.js': (req, res) => import('node:fs').then((fs) => fs.createReadStream(join(root, 'dist/bindweb.standalone.js')).pipe(res)) } });
      const r = await use(t, `${s.url}/b.html`);
      t.equal([r.text, r.errors], ['Clicked 2', []], 'page');
      t.equal(s.seen.filter((p) => p !== '/favicon.ico'), ['/b.html', '/bindweb.standalone.js'], 'what it asked for');
      s.close();
      writeFileSync(join(temp, 'c.html'), counter('bindweb/bindweb.standalone.js'));
      t.equal((await use(t, `file://${temp}/c.html`)).text, 'Clicked 2', 'from a file');
    },
  },
  {
    name: 'from another server, with a strict policy',
    check: async (t) => {
      const cdn = await serve(join(root, 'dist'));
      const policy = `default-src 'self'; script-src ${cdn.url} 'wasm-unsafe-eval' blob:; worker-src blob:; connect-src 'self' ${cdn.url}; style-src 'self'`;
      const s = await serve(temp, { extra: { 'content-security-policy': policy } });
      writeFileSync(join(temp, 'd.html'), counter(`${cdn.url}/bindweb.js`));
      const r = await use(t, `${s.url}/d.html`);
      t.equal([r.text, r.errors, r.log], ['Clicked 2', [], []], 'page');
      cdn.close(); s.close();
    },
  },
  {
    name: 'not enough stack in the worker: a second try on the page',
    check: async (t) => {
      const context = await t.browser.newContext(), page = await context.newPage(), s = await serve(temp);
      await page.addInitScript(() => {
        // This worker always answers that its stack is too small.
        globalThis.Worker = class extends Worker {
          set onmessage(fn) { super.onmessage = (e) => fn(e.data.type === 'done' ? { data: { ...e.data, result: { ok: false, wasm: null, messages: ['Error: the compiler itself failed (Maximum call stack size exceeded)'], timing: {} } } } : e); }
        };
      });
      await page.goto(`${s.url}/a.html`);
      await page.waitForFunction(() => document.documentElement.dataset.bindweb, null, { timeout: 60000 });
      await page.click('main button'); await t.soon();
      t.equal([await page.innerText('main'), await page.evaluate(() => !!bindweb.page.client.here)], ['Clicked 1', true], 'page');
      await context.close(); s.close();
    },
  },
  {
    name: 'two programs that do not share names',
    check: async (t) => {
      writeFileSync(join(temp, 'e.html'), `<!doctype html><script src="${t.url}/dist/bindweb.js"></script><p id="a"></p><p id="b"></p>
<script type="nim">
import bindweb
let who = "first"
page["#a"].text = who
</script>
<script type="nim" env="other" config='{"mode": "release"}'>
import bindweb
let who = "second"
page["#b"].text = who & (when defined(release): " release" else: " debug")
</script>`);
      const s = await serve(temp);
      const r = await use(t, `${s.url}/e.html`);
      t.equal([r.text.replace(/\s+/g, ' '), r.errors], ['first second release', []], 'page');
      s.close();
    },
  },
  {
    name: 'a package from GitHub',
    check: async (t) => {
      const list = { files: ['/tiny.nimble', '/src/tiny.nim', '/src/tiny/more.nim', '/tests/t1.nim', '/readme.md'].map((name) => ({ name })) };
      const files = { '/tiny.nimble': 'srcDir = "src"\n', '/src/tiny.nim': 'import tiny/more\nexport more\nproc hello*(): string = "tiny " & $more.size\n', '/src/tiny/more.nim': 'const size* = 3\n' };
      const context = await t.browser.newContext(), page = await context.newPage();
      const headers = { 'access-control-allow-origin': '*' };
      await context.route('https://data.jsdelivr.com/**', (r) => r.fulfill({ json: list, headers }));
      const seen = [];
      await context.route('https://cdn.jsdelivr.net/**', (r) => { const p = new URL(r.request().url()).pathname; seen.push(p); const f = files[p.replace('/gh/ann/tiny@1.0.0', '')]; r.fulfill(f ? { body: f, headers } : { status: 404, headers }); });
      writeFileSync(join(temp, 'f.html'), `<!doctype html><script src="${t.url}/dist/bindweb.js"></script><p id="a"></p>
<script type="nim-config">packages = ["ann/tiny@1.0.0"]</script>
<script type="nim">
import bindweb, tiny
page["#a"].text = hello()
</script>`);
      const s = await serve(temp);
      await page.goto(`${s.url}/f.html`);
      await page.waitForFunction(() => document.documentElement.dataset.bindweb);
      t.equal(await page.evaluate(() => document.body.innerText.trim()), 'tiny 3', 'page');
      t.ok(!seen.some((p) => /tests|readme/.test(p)), `too many files: ${seen}`);
      await context.close(); s.close();
    },
  },
  {
    name: 'mistakes in the settings and missing files are explained',
    check: async (t) => {
      const page = (config, code = 'echo 1', attributes = '') => `<!doctype html><script src="${t.url}/dist/bindweb.js"></script><script type="nim-config">${config}</script><script type="nim" ${attributes}>${code}</script>`;
      const s = await serve(temp);
      for (const [name, html, want] of [
        ['key', page('fles = {}'), /no option "fles"/], ['toml', page('a = ['), /Cannot read the settings/],
        ['file', page('[files]\n"gone.txt" = ""'), /gone\.txt could not be loaded: the server answered 404/],
        ['src', page('', '', 'src="gone.nim"'), /gone\.nim could not be loaded/],
        ['package', page('packages = ["not a name"]'), /must look like "user\/repo"/],
        ['module', page('', 'import helperz'), /helperz/],
        ['nim-app', page('').replace('<script type="nim"', '<h1>{{ name }}</h1><script type="nim"'), /\{\{ name \}\} is only a text here/],
        ['outside', page('').replace('<script type="nim"', '<p nim-show="true">x</p><script type="nim"'), /nim-show on <p> only works inside a live part/],
      ]) {
        writeFileSync(join(temp, 'g.html'), html);
        const r = await use(t, `${s.url}/g.html`);
        t.ok(want.test(r.errors.join(' ')), `${name}: ${r.errors.join(' ').slice(0, 300) || 'no message'}`);
      }
      s.close();
    },
  },
  {
    name: 'many pages open at once, and a second visit without the compiler',
    check: async (t) => {
      const context = await t.browser.newContext(), s = await serve(root);
      const open = async () => { const p = await context.newPage(); const t0 = Date.now(); await p.goto(`${s.url}/tests/pages/live.html`); await p.waitForFunction(() => document.documentElement.dataset.bindweb, null, { timeout: 60000 }); return [p, Date.now() - t0]; };
      const [[a], [b]] = await Promise.all([open(), open()]);
      t.equal(await b.evaluate(() => document.documentElement.dataset.bindweb), 'ready', 'second page');
      s.seen.length = 0;
      const [c, ms] = await open();
      t.equal(s.seen.filter((p) => /pack/.test(p)), [], 'compiler parts asked for');
      t.ok(ms < 3000, `a second visit took ${ms} ms`);
      await a.close(); await b.close(); await c.close(); await context.close(); s.close();
    },
  },
];
