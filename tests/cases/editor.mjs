// The code editor: typing, running, mistakes, previews of whole pages, and
// finished pages made in the browser.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempFolder } from '../temp.mjs';

const temp = tempFolder();
export const setup = { own: true };
const show = async (t, html) => {
  const page = t.page;
  writeFileSync(join(temp, 'page.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><title>x</title><script src="${t.url}/dist/bindweb.js"></script>${html}</html>`);
  await page.route('**/editor-test.html', (r) => r.fulfill({ path: join(temp, 'page.html'), contentType: 'text/html' }));
  await page.goto(`${t.url}/editor-test.html`);
  await page.waitForFunction(() => globalThis.bindweb && document.querySelector('bindweb-editor')?.shadowRoot);
  return page;
};
const code = (page) => page.evaluate(() => document.querySelector('bindweb-editor').value);
const output = (page) => page.evaluate(() => { const o = document.querySelector('.bw-editor-output'); return [o.innerText.trim(), o.querySelector('bindweb-terminal')?.shadowRoot.textContent ?? '', o.querySelector('bindweb-error')?.shadowRoot.querySelector('h2').textContent ?? '']; });
const run = async (page) => { await page.locator('bindweb-editor button.run').click(); await page.waitForFunction(() => !document.querySelector('bindweb-editor').button.disabled, null, { timeout: 60000 }); };

export default [
  {
    name: 'run, change, run again, reset',
    check: async (t) => {
      const page = await show(t, `<script type="nim-editor" name="hello.nim">
  import bindweb
  display "Hello"
  var n = 0
  every 0.02: (n += 1; page["#ticks"].text = $n)
  display html.b("0", id = "ticks")
  echo "to the terminal"
</script>`);
      t.equal(await code(page), 'import bindweb\ndisplay "Hello"\nvar n = 0\nevery 0.02: (n += 1; page["#ticks"].text = $n)\ndisplay html.b("0", id = "ticks")\necho "to the terminal"', 'code');
      await run(page);
      const [shown, terminal] = await output(page);
      t.ok(/^Hello\s+\d+$/.test(shown) && terminal === 'to the terminal\n', `first run: ${JSON.stringify([shown, terminal])}`);
      await page.evaluate(() => { const e = document.querySelector('bindweb-editor'); e.area.focus(); e.area.setSelectionRange(24, 29); });
      await page.keyboard.type('Servus');
      t.equal(await page.locator('bindweb-editor button', { hasText: 'Reset' }).isVisible(), true, 'reset button');
      await run(page);
      await page.waitForTimeout(100);
      t.ok(/^Servus/.test((await output(page))[0]), `second run: ${(await output(page))[0]}`);
      t.equal(await page.locator('.bw-editor-output .bw-output').count(), 1, 'outputs');
      await page.locator('bindweb-editor button', { hasText: 'Reset' }).click();
      t.ok((await code(page)).includes('"Hello"'), 'reset');
    },
  },
  {
    name: 'a mistake is shown and marked',
    check: async (t) => {
      const page = await show(t, '<script type="nim-editor">\nimport bindweb\nlet a = 1\ndispaly a\n</script>');
      await run(page);
      t.ok(/dispaly/.test((await output(page))[2]), `title: ${(await output(page))[2]}`);
      t.equal(await page.evaluate(() => { const e = document.querySelector('bindweb-editor'); return Math.round((e.markEl.offsetTop - 12) / parseFloat(getComputedStyle(e.shown).lineHeight)); }), 2, 'marked line (from 0)');
      await page.evaluate(() => { document.querySelector('bindweb-editor').area.focus(); });
      await page.keyboard.type(' ');
      t.equal(await page.evaluate(() => document.querySelector('bindweb-editor').markEl), null, 'mark after a change');
    },
  },
  {
    name: 'typing: indentation, Tab, comments, undo',
    check: async (t) => {
      const page = await show(t, '<body><script type="nim-editor">\n</script><button id="after">after</button>');
      const put = (text) => page.evaluate((s) => { const e = document.querySelector('bindweb-editor'); e.value = s; e.area.focus(); e.area.setSelectionRange(s.length, s.length); }, text);
      await put('');
      await page.keyboard.type('proc f() =');
      await page.keyboard.press('Enter');
      await page.keyboard.type('if a:');
      await page.keyboard.press('Enter');
      await page.keyboard.type('echo 1');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Backspace');
      await page.keyboard.type('echo 2');
      t.equal(await code(page), 'proc f() =\n  if a:\n    echo 1\n  echo 2', 'indentation');
      await page.keyboard.press('ControlOrMeta+/');
      t.equal((await code(page)).split('\n')[3], '  # echo 2', 'comment');
      await page.keyboard.press('ControlOrMeta+/');
      t.equal((await code(page)).split('\n')[3], '  echo 2', 'comment off');
      await put('a\nb');
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.press('Tab');
      t.equal(await code(page), '  a\n  b', 'indent lines');
      await page.keyboard.press('Shift+Tab');
      t.equal(await code(page), 'a\nb', 'and back');
      await page.keyboard.press('ControlOrMeta+z');
      t.equal(await code(page), '  a\n  b', 'undo');
      await put('x');
      await page.keyboard.press('Tab');
      t.equal(await code(page), 'x ', 'Tab goes to the next even column');
      await page.keyboard.press('Escape');
      await page.keyboard.press('Tab');
      t.equal([await page.evaluate(() => document.activeElement?.id), await code(page)], ['after', 'x '], 'Esc, Tab leaves');
    },
  },
  {
    name: 'a page in a frame, with this page\'s compiler',
    check: async (t) => {
      const page = await show(t, `<bindweb-editor name="counter.html"><pre>${`<main nim-app>
  <h2>{{ n }}</h2>
  <button nim-click="n += 1">more</button>
  <input nim-model="who"> <b>{{ who }}</b>
</main>
<script type="nim">
  import bindweb
  var n = 0
  var who = storage.get("who", "nobody")
</script>`.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre></bindweb-editor>`);
      const asked = [];
      page.on('request', (r) => { if (/pack/.test(r.url())) asked.push(r.url()); });
      await run(page);
      const frame = page.frameLocator('iframe');
      await frame.locator('button').click();
      await frame.locator('button').click();
      await frame.locator('input').fill('Ada');
      t.equal([await frame.locator('h2').innerText(), await frame.locator('b').innerText()], ['2', 'Ada'], 'frame');
      t.equal(asked.length, 2, 'packs asked for');
      const height = await page.evaluate(() => document.querySelector('iframe').offsetHeight);
      t.ok(height > 80 && height < 260, `height ${height}`);
      await page.evaluate(() => { const e = document.querySelector('bindweb-editor'); e.value = e.value.replace('var n = 0', 'var n = zero'); });
      await run(page);
      await page.waitForTimeout(100);
      t.equal(await page.evaluate(() => { const e = document.querySelector('bindweb-editor'); return e.markEl && Math.round((e.markEl.offsetTop - 12) / parseFloat(getComputedStyle(e.shown).lineHeight)); }), 7, 'marked line (from 0)');
    },
  },
  {
    name: 'a frame that may not touch this page',
    check: async (t) => {
      const page = await show(t, '<bindweb-editor sandbox="allow-scripts"><pre>&lt;p id="a">&lt;/p>&lt;script type="nim">\nimport bindweb\nvar visits = 0\nremember visits\nvisits += 1\nstorage["k"] = "v"\npage["#a"].text = $window.origin & " " & $visits & " " & storage.get("k") & " " & $("k" in storage)\n&lt;/script></pre></bindweb-editor>');
      await run(page);
      t.equal(await page.frameLocator('iframe').locator('#a').innerText(), 'null 1 v true', 'origin, and storage that is only in memory');
    },
  },
  {
    name: 'edits can stay for the next visit',
    check: async (t) => {
      const html = '<script type="nim-editor" keep="k1">\necho 1\n</script>';
      let page = await show(t, html);
      await page.evaluate(() => { const a = document.querySelector('bindweb-editor').area; a.focus(); a.setSelectionRange(0, 0); });
      await page.keyboard.type('# mine');
      page = await show(t, html);
      t.equal(await code(page), '# mineecho 1', 'kept');
    },
  },
  {
    name: 'a finished page made in the browser',
    check: async (t) => {
      const page = await show(t, '<script type="nim-editor">\n</script>');
      const made = await page.evaluate(async () => {
        const html = `<!doctype html><html><head><title>Made here</title><script src="bindweb.js"></${''}script></head><body><main nim-app><button nim-click="n += 1">{{ n }}</button></main><script type="nim">\nvar n = 5\n</${''}script></body></html>`;
        const r = await bindweb.build(html);
        const bad = await bindweb.build(html.replace('var n', 'var m')).catch((e) => e.message);
        return { html: r.html, bad };
      });
      t.ok(/m|n/.test(made.bad) && /declared|know/.test(made.bad), `a mistake: ${made.bad}`);
      writeFileSync(join(temp, 'made.html'), made.html);
      const other = await (await t.browser.newContext({ offline: true })).newPage();
      await other.goto(`file://${temp}/made.html`);
      await other.waitForFunction(() => document.documentElement.dataset.bindweb);
      await other.click('button');
      t.equal([await other.innerText('button'), await other.title()], ['6', 'Made here'], 'finished page');
      t.ok(made.html.length < 90000, `size ${made.html.length}`);
      await other.context().close();
    },
  },
];
