// The documentation: every live example on every page runs (or fails, where the
// text says so), links lead somewhere, and the playground works.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { permissions } from '../browser.mjs';
import { serve } from '../../src/cli/serve.js';

export const setup = { own: true, context: { viewport: { width: 1300, height: 900 } } };
const root = new URL('../../', import.meta.url).pathname, site = join(root, 'docs/site');
const live = existsSync(join(root, 'docs/data/live.json')) ? JSON.parse(readFileSync(join(root, 'docs/data/live.json'), 'utf8')) : [];
const online = !process.env.OFFLINE;
let server = null;
// The rules under which the site can be served: nothing from elsewhere but what its examples ask for.
const POLICY = "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: https://cdn.jsdelivr.net; worker-src blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; media-src 'self' data: blob:; connect-src 'self' https: wss:; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self' https://codepen.io https://jsfiddle.net; frame-ancestors 'none'";
// SITE_URL=https://... tests a deployed site instead of docs/site.
const at = async () => process.env.SITE_URL ?? (server ??= await serve(site, { extra: { 'content-security-policy': POLICY } })).url;

const pages = [...new Set(live.map((l) => l.page))];
export default [
  ...pages.map((id) => ({
    name: `examples of ${id}`,
    check: async (t) => {
      const page = await t.context.newPage();
      await page.goto(`${await at()}/${id === 'index' ? '' : `${id}.html`}`);
      await page.waitForFunction(() => globalThis.bindweb && [...document.querySelectorAll('bindweb-editor')].every((e) => e.box));
      const list = live.filter((l) => l.page === id);
      t.equal(await page.locator('bindweb-editor').count(), list.length, 'editors');
      for (const [i, l] of list.entries()) {
        if (l.network && !online) continue;
        const r = await page.evaluate(async (n) => {
          const e = document.querySelectorAll('bindweb-editor')[n];
          const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
          while (e.button.disabled) await wait(20);          // `run` started it already
          await e.run();
          await wait(120);
          const deep = (root) => { let s = ''; for (const x of root.querySelectorAll('*')) if (x.shadowRoot && x.localName === 'bindweb-terminal') s += x.shadowRoot.textContent; return s; };
          const doc = e.out.querySelector('iframe')?.contentDocument;
          const where = doc?.body ?? e.out;
          const errors = [...where.querySelectorAll('bindweb-error')].map((x) => x.shadowRoot.querySelector('h2').textContent);
          const text = () => `${where.innerText.trim()} ${deep(where)}`.trim();
          for (let k = 0; k < 40 && !text() && !errors.length; k++) await wait(100);
          return { errors, text: text() };
        }, i);
        if (process.env.SHOW) console.log(`    ${id}/${l.name}: ${JSON.stringify(r.text).slice(0, 400)} ${r.errors}`);
        t.equal(r.errors.length > 0, !!l.fails, `${l.name}: ${r.errors.join(' ')}`);
        if (!l.fails && !/canvas/.test(l.name)) t.ok(r.text.length > 0, `${l.name}: nothing to see`);
      }
      await page.close();
    },
  })),
  {
    name: 'links lead somewhere',
    check: async (t) => {
      const ids = new Map();
      const read = (f) => { if (!ids.has(f)) { const h = readFileSync(join(site, f), 'utf8'); ids.set(f, new Set([...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))); } return ids.get(f); };
      for (const f of readdirSync(site).filter((n) => n.endsWith('.html'))) {
        const html = readFileSync(join(site, f), 'utf8').replace(/<bindweb-editor[\s\S]*?<\/bindweb-editor>|<pre[\s\S]*?<\/pre>|<script type="nim">[\s\S]*?<\/script>/g, '');
        for (const [, to] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
          if (/^(https?:|data:|mailto:)/.test(to)) continue;
          const [path, hash] = to.split('#');
          const file = path === '' ? f : path === './' ? 'index.html' : path;
          t.ok(existsSync(join(site, file)), `${f}: ${to}`);
          if (hash && file.endsWith('.html') && file !== 'playground.html') t.ok(existsSync(join(site, file)) && read(file).has(hash), `${f}: no #${hash} in ${file}`);
        }
      }
    },
  },
  {
    name: 'search',
    check: async (t) => {
      const page = await t.context.newPage();
      await page.goto(`${await at()}/start.html`);
      await page.keyboard.press('/');
      await page.keyboard.type('remember');
      await page.waitForSelector('.results a');
      const hits = await page.locator('.results a').allInnerTexts();
      t.ok(/remember/.test(hits[0]), `first hit: ${hits[0]}`);
      await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
      await page.waitForURL(/#/);
      t.ok(/data\.html#remember|api\.html#store-remember/.test(page.url()), page.url());
      await page.close();
    },
  },
  {
    name: 'playground: example, change, link, download, finished page',
    check: async (t) => {
      const context = await t.browser.newContext({ ...permissions(['clipboard-read', 'clipboard-write']), viewport: { width: 1300, height: 800 } }), page = await context.newPage(), log = [];
      page.on('pageerror', (e) => log.push(e.message));
      const url = await at();
      const ready = (p) => p.waitForFunction(() => document.documentElement.dataset.bindweb && document.querySelector('iframe')?.contentDocument?.documentElement?.dataset.bindweb === 'ready', null, { timeout: 60000 });
      await page.goto(`${url}/playground.html#example=counter`);
      await ready(page);
      const frame = page.frameLocator('iframe');
      await frame.locator('button').last().click();
      t.equal(await frame.locator('h1').innerText(), '1', 'the example runs');
      await page.evaluate(() => { const e = document.getElementById('code'); e.value = e.value.replace('var count = 0', 'var count = 41'); e.changed(); });
      await page.locator('bindweb-editor button.run').click();
      await page.waitForFunction(() => document.querySelector('iframe')?.contentDocument?.querySelector('h1')?.textContent === '41');
      await page.click('button:has-text("Copy link")');
      await page.waitForFunction(() => /#z=/.test(location.hash));
      t.ok(/The link is/.test(await page.locator('.tools p').innerText()), 'message');
      const link = page.url();
      const [plain] = await Promise.all([page.waitForEvent('download'), page.click('#more summary').then(() => page.click('button:has-text("Download page")'))]);
      t.ok(readFileSync(await plain.path(), 'utf8').includes('var count = 41'), 'page');
      const [done] = await Promise.all([page.waitForEvent('download'), page.click('#more summary').then(() => page.click('button:has-text("Download finished page")'))]);
      const file = readFileSync(await done.path(), 'utf8');
      t.ok(file.includes('bindweb-program') && !file.includes('var count'), 'finished page');
      // Somebody opens the link: nothing runs by itself, and the frame has no access to this site.
      const other = await (await t.browser.newContext({ viewport: { width: 1300, height: 800 } })).newPage();
      await other.goto(link);
      await other.waitForFunction(() => document.documentElement.dataset.bindweb && /came with a link/.test(document.querySelector('.tools').innerText));
      t.equal(await other.locator('iframe').count(), 0, 'frames before Run');
      await other.locator('bindweb-editor button.run').click();
      await other.frameLocator('iframe').locator('h1:has-text("41")').waitFor({ timeout: 30000 });
      t.equal(await other.evaluate(() => document.querySelector('iframe').contentDocument), null, 'access to the frame');
      // It is kept, but it stays shut off on the next visit, until something of one's own is opened.
      await other.goto('about:blank'); await other.goto(`${url}/playground.html`);
      await other.waitForFunction(() => document.documentElement.dataset.bindweb && /came with a link/.test(document.querySelector('.tools').innerText));
      await other.waitForTimeout(400);
      t.equal(await other.evaluate(() => [document.querySelectorAll('iframe').length, /allow-same-origin/.test(document.getElementById('code').getAttribute('sandbox') ?? 'allow-same-origin'), document.getElementById('code').value.includes('var count = 41')]), [0, false, true], 'the kept page next time');
      await other.selectOption('.tools select', 'counter');
      await other.waitForFunction(() => document.querySelector('iframe')?.contentDocument?.querySelector('h1')?.textContent === '0', null, { timeout: 30000 });
      t.equal(await other.evaluate(() => [document.getElementById('code').getAttribute('sandbox'), document.querySelector('.foreign')]), [null, null], 'one of the examples');
      await other.context().close();
      // The own page is still there next time.
      await page.goto(`${url}/playground.html`);
      await page.waitForFunction(() => document.querySelector('iframe')?.contentDocument?.querySelector('h1')?.textContent === '41', null, { timeout: 30000 });
      t.equal(log, [], 'errors');
      await context.close();
    },
  },
];
