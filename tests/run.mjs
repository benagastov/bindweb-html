// Runs the tests in a real browser.
//   node tests/run.mjs              all of them
//   node tests/run.mjs events ui    only the files whose name has one of these words
//   ENGINE=webkit node tests/run.mjs
import { readdirSync } from 'node:fs';
import { launch, listen } from './browser.mjs';
import { serve } from '../src/cli/serve.js';

const root = new URL('..', import.meta.url).pathname;
const words = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const only = process.env.ONLY;                      // part of a test's name
const files = readdirSync(new URL('./cases', import.meta.url)).filter((f) => f.endsWith('.mjs') && (!words.length || words.some((w) => f.includes(w)))).sort();

const server = await serve(root, { routes: (await import('./routes.mjs')).routes });
const browser = await launch();
let passed = 0; const failed = [];
const started = Date.now();

for (const file of files) {
  const { default: cases, setup } = await import(`./cases/${file}`);
  const context = await browser.newContext(setup?.context);
  const page = await context.newPage();
  const log = listen(page);
  const blank = async () => {
    await page.goto(`${server.url}/tests/pages/blank.html`);
    await page.waitForFunction(() => globalThis.bindweb);
  };
  if (!setup?.own) await blank();
  console.log(`\n${file.replace('.mjs', '')}`);
  for (const test of cases) {
    if (only && !test.name.includes(only)) continue;
    log.length = 0;
    const t0 = Date.now();
    const problems = [];
    const t = {
      url: server.url, page, context, browser, log, server,
      equal(got, want, what = '') { if (JSON.stringify(got) !== JSON.stringify(want)) problems.push(`${what ? `${what}: ` : ''}got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`); },
      ok(value, what) { if (!value) problems.push(what); },
      text: (sel = '#out') => page.locator(sel).innerText(),
      soon: (ms = 40) => page.waitForTimeout(ms),
      errors: () => page.evaluate(() => [...document.querySelectorAll('bindweb-error')].map((e) => e.shadowRoot.textContent)),
      /** Compile and run a program in the page; its echo lines come back. */
      async run(code, { html = '<div id="out"></div>', options = {} } = {}) {
        return page.evaluate(async ([c, h, o]) => {
          globalThis.program?.stop();
          document.querySelectorAll('bindweb-error, .bw-output').forEach((e) => e.remove());
          document.getElementById('test').innerHTML = h;
          const lines = (globalThis.linesAll = []);
          globalThis.realLog ??= console.log;
          console.log = (...a) => { lines.push(a.join(' ')); globalThis.realLog(...a); };
          globalThis.program = await globalThis.bindweb.run(c, o);
          return { ok: globalThis.program.ok, lines: [...lines] };
        }, [code, html, options]);
      },
    };
    try {
      if (test.code != null) {
        const r = await t.run(test.code, test);
        if (!r.ok && !test.fails) problems.push(`did not run: ${(await t.errors()).join(' ').slice(0, 900)}`);
        if (test.echo != null) t.equal(r.lines.join('\n'), test.echo, 'echo');
      }
      if (!problems.length && test.check) await test.check(t);
    } catch (e) { problems.push(String(e.stack ?? e).slice(0, 900)); }
    const ms = Date.now() - t0;
    if (problems.length) {
      failed.push(`${file}: ${test.name}`);
      console.log(`  FAIL ${test.name} (${ms} ms)\n       ${problems.join('\n       ')}`);
      const errors = log.filter((l) => /error/i.test(l)).slice(0, 6);
      if (errors.length) console.log(`       console: ${errors.join('\n                ').slice(0, 1500)}`);
    } else { passed++; console.log(`  ok   ${test.name} (${ms} ms)`); }
  }
  await context.close();
}
await browser.close();
server.close();
console.log(`\n${passed} passed, ${failed.length} failed, ${Math.round((Date.now() - started) / 1000)} s`);
if (failed.length) console.log(failed.map((f) => `  ${f}`).join('\n'));
process.exit(failed.length ? 1 : 0);          // also when a server of a test is still open
