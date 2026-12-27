// The same libraries that people use, from the internet. Stand-ins in the other tests can be wrong
// about the shape of a library; this one cannot. Without internet: OFFLINE=1 leaves it out.
export const setup = { own: true };
const NPM = 'https://cdn.jsdelivr.net/npm/';

const libraries = [
  ['canvas-confetti, a default and names', 'canvas-confetti@1.9.3', 'discard lib((particleCount: 5))\ndiscard lib.create(html.canvas().js, (resize: false))\necho document.querySelectorAll("canvas").length', '1'],
  ['dayjs, only a default', 'dayjs@1.11.13', 'echo lib("2026-12-27").format("YYYY/MM/DD")', '2026/12/27'],
  ['lodash, a default with functions', 'lodash@4.17.21', 'echo lib.chunk(@[1, 2, 3, 4], 2)\necho lib(@[1, 2, 3]).map(proc (x: int): int = x * 2).value()', '[[1,2],[3,4]]\n[2,4,6]'],
  ['d3, only names', 'd3@7.9.0', 'echo lib.scaleLinear().domain(@[0, 10]).range(@[0, 100])(5)', '50'],
  ['chart.js, a default class', 'chart.js@4.4.7/auto', 'let c = html.canvas()\ndisplay c\necho lib.new(c.js, (type: "bar", data: (labels: @["a"], datasets: @[(label: "n", data: @[1])]))).config.type', 'bar'],
];
const ways = [['jsModule', (url) => 'jsModule("lib")'], ['jsImport', (url) => `await jsImport("${url}")`]];

const open = async (t, path, body) => {
  const p = await t.context.newPage(), log = [];
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location().url)) log.push(m.text().slice(0, 400)); });
  p.on('pageerror', (e) => log.push(e.message));
  if (body) await p.route('**/real-test.html', (r) => r.fulfill({ body, contentType: 'text/html' }));
  await p.goto(`${t.url}/${path}`);
  await p.waitForFunction(() => document.documentElement.dataset.bindweb, null, { timeout: 60000 });
  return { p, log };
};

export default process.env.OFFLINE ? [] : [
  ...libraries.map(([name, id, code, wanted]) => ({
    name,
    check: async (t) => {
      for (const [way, get] of ways) {
        const url = `${NPM}${id}/+esm`;
        const { p, log } = await open(t, 'real-test.html', `<!doctype html><meta charset="utf-8"><script src="${t.url}/dist/bindweb.js"></script>
<script type="nim-config">\n[js_modules]\n"${url}" = "lib"\n</script>
<script type="nim" terminal>\nimport bindweb\nasync:\n  let lib = ${get(url)}\n${code.split('\n').map((l) => `  ${l}`).join('\n')}\n  echo "end"\n</script>`);
        await p.waitForFunction(() => /end\s*$/.test(((e) => (e?.shadowRoot ?? e)?.querySelector('pre')?.textContent ?? (e?.shadowRoot ?? e)?.textContent ?? '')(document.querySelector('bindweb-terminal'))) || document.querySelector('bindweb-error'), null, { timeout: 20000 }).catch(() => {});
        t.equal([(await p.evaluate(() => ((e) => (e?.shadowRoot ?? e)?.querySelector('pre')?.textContent ?? (e?.shadowRoot ?? e)?.textContent ?? '')(document.querySelector('bindweb-terminal')))).trim(), log], [`${wanted}\nend`, []], way);
        await p.close();
      }
    },
  })),
  { name: 'the confetti example', check: async (t) => {
    const { p, log } = await open(t, 'examples/confetti.html');
    for (const id of ['#go', '#rain']) { await p.click(id); await p.waitForTimeout(400); t.equal(await p.locator('canvas').count(), 1, id); await p.waitForTimeout(3300); }
    t.equal(log, [], 'errors'); await p.close();
  } },
  { name: 'the hash example, a Nim package from GitHub', check: async (t) => {
    const { p, log } = await open(t, 'examples/hash.html');
    await p.fill('textarea', 'abc');
    t.equal([await p.locator('dd').first().innerText(), await p.locator('dd').last().innerText(), log], ['ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', '900150983cd24fb0d6963f7d28e17f72', []]); await p.close();
  } },
  { name: 'the weather example', check: async (t) => {
    const { p, log } = await open(t, 'examples/weather.html');
    await p.waitForFunction(() => document.querySelectorAll('tr').length > 2, null, { timeout: 15000 }); t.equal(log, [], 'errors'); await p.close();
  } },
];
