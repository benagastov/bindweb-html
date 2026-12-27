// The command line tool, and the pages it makes. One page is opened in every
// form it can have; all of them must look and behave the same.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { serve } from '../../src/cli/serve.js';
import { dedent } from '../../src/js/program.js';
import { tempFolder } from '../temp.mjs';

const root = new URL('../..', import.meta.url).pathname;
const temp = tempFolder();
const tool = (...args) => {
  const options = typeof args[args.length - 1] === 'object' ? args.pop() : {};
  const r = spawnSync(process.execPath, [join(root, 'dist/cli.mjs'), ...args], { encoding: 'utf8', cwd: temp, env: { ...process.env, NO_COLOR: '1' }, ...options });
  return { code: r.status, out: r.stdout + r.stderr };
};
const site = join(root, 'tests/pages/site');
export const setup = { own: true };

/** Use the page like a visitor and write down what there is to see. */
async function visit(t, address) {
  const context = await t.browser.newContext(), page = await context.newPage();
  const log = [], asked = [];
  page.on('console', (m) => { if (m.type() === 'error') log.push(m.text()); });
  page.on('pageerror', (e) => log.push(e.message));
  page.on('request', (r) => asked.push(r.url().split('/').pop().split('?')[0]));
  await page.goto(address);
  await page.waitForFunction(() => document.documentElement.dataset.bindweb, null, { timeout: 30000 });
  await page.click('#plus'); await page.click('#plus');
  await page.fill('#n', 'Grace');
  await page.click('#outside');
  await page.waitForTimeout(150);
  const seen = await page.evaluate(() => ({
    state: document.documentElement.dataset.bindweb, text: document.body.innerText.replace(/\s+/g, ' ').trim(), cities: [...document.querySelectorAll('li')].map((l) => l.textContent),
    big: getComputedStyle(document.querySelector('.big')).color, more: getComputedStyle(document.querySelector('h2')).color, image: document.querySelector('img').naturalWidth, plain: window.plain,
    model: document.getElementById('n').value, inert: document.querySelector('main').inert,
  }));
  await context.close();
  return { seen, log, asked };
}
let wanted = null;

export default [
  {
    name: 'a page with settings, modules, data and styles (development)',
    check: async (t) => {
      const r = await visit(t, `${t.url}/tests/pages/site/index.html`);
      t.equal(r.log, [], 'errors');
      t.equal(r.seen, {
        state: 'ready', text: 'Built page outside 1 Count 2 + Kyoto Nara more than one Hi Grace shown by script 2: 42 12 fancy between end'.replace('shown by script 2: 42 12 fancy between end', 'between shown by script 2: 42 12 fancy end'),
        cities: ['Kyoto', 'Nara'], big: 'rgb(10, 20, 30)', more: 'rgb(1, 2, 3)', image: 20, plain: 'plain script ran', model: 'Grace', inert: false,
      }, 'page');
      wanted = r.seen;
    },
  },
  {
    name: 'the built folder does the same without a compiler',
    check: async (t) => {
      const r = tool('build', site, '-o', 'site');
      t.equal(r.code, 0, `exit (${r.out})`);
      const files = readdirSync(join(temp, 'site'), { recursive: true }).map(String).filter((f) => /\.\w+$/.test(f)).map((f) => f.replace(/\.\w{8}\.wasm$/, '.#.wasm')).sort();
      t.equal(files, ['about.html', 'bindweb-app.js', 'data/cities.csv', 'deep/other.#.wasm', 'deep/other.html', 'dot.svg', 'index.#.wasm', 'index.html', 'look.css', 'more.css', 'plain.js', 'shapes.js'], 'files');
      const s = await serve(join(temp, 'site'), { extra: { 'content-security-policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'" } });
      const v = await visit(t, `${s.url}/index.html`);
      s.close();
      t.equal(v.log, [], 'errors');
      t.equal(v.seen, wanted, 'page');
      t.ok(!v.asked.some((a) => /pack|^bindweb\.js/.test(a)), `asked for the compiler: ${v.asked}`);
    },
  },
  {
    name: 'one file, opened from the disk',
    check: async (t) => {
      const r = tool('build', join(site, 'index.html'), '--single', '-o', 'one');
      t.equal(r.code, 0, `exit (${r.out})`);
      t.equal(readdirSync(join(temp, 'one')), ['index.html'], 'files');
      const v = await visit(t, `file://${temp}/one/index.html`);
      t.equal(v.log, [], 'errors');
      t.equal(v.seen, wanted, 'page');
      t.equal(v.asked.filter((a) => a !== 'index.html' && !/^[A-Za-z0-9+/=]*$/.test(a)), [], 'other files it asked for');
    },
  },
  {
    name: 'a single page takes along the files it names',
    check: async (t) => {
      const r = tool('build', join(site, 'index.html'), '-o', 'page');
      t.equal(r.code, 0, `exit (${r.out})`);
      const files = readdirSync(join(temp, 'page'), { recursive: true }).map(String).filter((f) => /\.\w+$/.test(f)).map((f) => f.replace(/\.\w{8}\.wasm$/, '.#.wasm')).sort();
      t.equal(files, ['bindweb-app.js', 'data/cities.csv', 'dot.svg', 'index.#.wasm', 'index.html', 'look.css', 'plain.js', 'shapes.js'], 'files');
    },
  },
  {
    name: 'a terminal and a question in a built page',
    check: async (t) => {
      const s = await serve(join(temp, 'site'));
      const page = await t.context.newPage();
      await page.goto(`${s.url}/deep/other.html`);
      await page.waitForFunction(() => document.documentElement.dataset.bindweb);
      await page.locator('bindweb-terminal input').fill('Ada');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(60);
      t.equal(await page.evaluate(() => document.querySelector('bindweb-terminal').shadowRoot.textContent), 'deep page\nName? Ada\nHello Ada\n', 'terminal');
      await page.close(); s.close();
    },
  },
  {
    name: 'new, check and build the starter app',
    check: async (t) => {
      t.equal(tool('new', 'my-app').code, 0, 'new');
      t.equal(tool('new', 'my-app').code, 1, 'new, a second time');
      const ok = tool('check', 'my-app');
      t.ok(ok.code === 0 && /ok\s+index\.html/.test(ok.out), `check: ${ok.out}`);
      t.equal(tool('build', 'my-app', '-o', 'out').code, 0, 'build');
      for (const [what, folder] of [['development', 'my-app'], ['built', 'out']]) {
        const s = await serve(join(temp, folder)), context = await t.browser.newContext(), page = await context.newPage();
        await page.goto(s.url);
        await page.waitForFunction(() => document.documentElement.dataset.bindweb);
        await page.fill('input[placeholder]', 'milk'); await page.keyboard.press('Enter');
        await page.locator('li input').first().check();
        await page.waitForTimeout(60);
        await page.reload();                                      // `remember` brings it back
        await page.waitForFunction(() => document.documentElement.dataset.bindweb);
        t.equal(await page.evaluate(() => [[...document.querySelectorAll('li')].map((l) => l.innerText.trim()), document.querySelector('li input').checked, document.querySelector('main p').innerText]), [['Change main.nim and save it', 'milk'], true, '1 of 2 left'], what);
        await context.close(); s.close();
      }
    },
  },
  {
    name: 'check shows the place of a mistake',
    check: async (t) => {
      const write = (name, text) => writeFileSync(join(temp, name), text);
      write('bad.html', '<!doctype html>\n<title>x</title>\n<p>one</p>\n<script type="nim">\nimport bindweb\nvar count = 0\necho cuont\n</script>\n');
      const a = tool('check', 'bad.html');
      t.equal(a.code, 1, 'exit');
      t.ok(/bad\.html, line 7: .*cuont/.test(a.out) && a.out.includes('count'), `names: ${a.out}`);
      const j = JSON.parse(tool('check', 'bad.html', '--json').out);
      t.equal([j.ok, j.problems[0].line, j.problems[0].column], [false, 7, 6], 'json');
      write('view.html', '<!doctype html>\n<main nim-app>\n  <p>{{ count }}</p>\n  <b nim-for="x of list">a</b>\n</main>\n<script type="nim">\nvar count = 0\n</script>\n');
      t.ok(/view\.html, line 4: .*must look like nim-for/.test(tool('check', 'view.html').out), `template: ${tool('check', 'view.html').out}`);
      write('view2.html', '<!doctype html>\n<main nim-app>\n  <p>{{ cont }}</p>\n</main>\n<script type="nim">\nvar count = 0\n</script>\n');
      t.ok(/view2\.html, line 3: /.test(tool('check', 'view2.html').out), `expression: ${tool('check', 'view2.html').out}`);
      for (const [html, want] of [
        ['<main nim-app>\n  <button nim-clck="n += 1">x</button></main>', /bad2\.html, line 3: There is no nim-clck.*Did you mean nim-click/],
        ['<p>\n  <b nim-if="n > 1">x</b></p>', /bad2\.html, line 3: nim-if on <b> only works inside a live part/],
        ['<h1>{{ n }}</h1>', /\{\{ n \}\} is only a text here/],
      ]) {
        write('bad2.html', `<!doctype html>\n${html}\n<script type="nim">\nvar n = 0\n</script>\n`);
        const { code, out } = tool('check', 'bad2.html');
        t.ok(code === 1 && want.test(out), `${html}: ${out}`);
      }
      write('mod.nim', 'import bindweb\nproc f*(): int = "a"\n');
      t.ok(/mod\.nim, line 2: /.test(tool('check', 'mod.nim').out), `module: ${tool('check', 'mod.nim').out}`);
      t.equal(tool('build', 'bad.html').code, 1, 'build of a bad page');
      t.equal(existsSync(join(temp, 'build/index.html')), false, 'nothing written');
    },
  },
  {
    name: 'indentation that comes from the HTML',
    check: async (t) => {
      for (const [code, want] of [
        ['\n  a\n    b\n', '\na\n  b\n'], ['a\n  b', 'a\n  b\n'],
        ['\n  const t = """<b>\n<i>\n  x"""\n  echo t\n', '\nconst t = """<b>\n<i>\n  x"""\necho t\n'],       // a text at the left edge
        ['\n  const t = """\n    in\n  too"""\n  echo t\n', '\nconst t = """\n  in\ntoo"""\necho t\n'],       // one that is indented with the rest
        ['\n  # say """ here\n  x\n', '\n# say """ here\nx\n'],
      ]) t.equal(dedent(code), want);
    },
  },
  {
    name: 'words the tool does not know',
    check: async (t) => {
      t.ok(/no command "biuld"/.test(tool('biuld').out), 'command');
      t.ok(/no option --singel/.test(tool('build', '--singel').out), 'option');
      t.ok(/does not exist/.test(tool('check', 'nowhere').out), 'folder');
      mkdirSync(join(temp, 'empty'), { recursive: true });
      t.ok(/no pages/.test(tool('check', 'empty').out), 'empty folder');
      t.ok(/bindweb new/.test(tool().out), 'help');
      t.equal(tool('--version').out.trim(), JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version, 'version');
    },
  },
];
