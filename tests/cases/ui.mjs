const body = (t) => t.page.evaluate(() => document.getElementById('out').innerText.replace(/\s+/g, ' ').trim());
export default [
  { name: 'counter, conditions, loops', code: `
import bindweb
var count = 0
var names = @["Ada", "Bob"]
ui "#out":
  h2 "Count ", count
  button("add", id = "add", on_click = count += 1)
  button("more", id = "more"):
    " ..."
  if count > 1: p "enough"
  ul:
    for i, n in names:
      li(n, " ", i):
        button("x", class = "del", on_click = names.delete(i))
onClick "#more": names.add "C" & $names.len`,
    check: async (t) => {
      t.equal(await body(t), 'Count 0 addmore ... Ada 0x Bob 1x');
      await t.page.click('#add'); await t.page.click('#add'); await t.page.click('#more'); await t.soon();
      t.equal(await body(t), 'Count 2 addmore ... enough Ada 0x Bob 1x C2 2x');
      await t.page.click('li:nth-child(1) .del'); await t.soon(); await t.page.click('li:nth-child(1) .del'); await t.soon();
      t.equal(await body(t), 'Count 2 addmore ... enough C2 0x');
    } },
  { name: 'inputs keep text, focus and cursor', code: `
import bindweb
var name = "Ada"
var age = 30
var ok = true
var size = "M"
var color = "red"
var note = "n"
var seconds = 0
ui "#out":
  p name, " ", age, " ", ok, " ", size, " ", color, " ", note, " ", seconds
  input(id = "name", model = name)
  input(id = "age", type = "number", model = age)
  input(id = "ok", type = "checkbox", model = ok)
  for s in ["S", "M", "L"]:
    input(type = "radio", name = "size", value = s, id = "r" & s, model = size)
  select(id = "color", model = color):
    for c in ["red", "green", "blue"]: option(c, value = c)
  textarea(id = "note", model = note)
every 0.05: inc seconds`,
    check: async (t) => {
      const p = t.page;
      t.equal([await p.inputValue('#name'), await p.inputValue('#age'), await p.isChecked('#ok'), await p.isChecked('#rM'), await p.isChecked('#rS'), await p.inputValue('#color'), await p.inputValue('#note')], ['Ada', '30', true, true, false, 'red', 'n']);
      await p.click('#name'); await p.keyboard.press('Home'); await p.keyboard.type('X', { delay: 40 }); await p.keyboard.type('Y', { delay: 80 });
      t.equal(await p.inputValue('#name'), 'XYAda'); t.equal(await p.evaluate(() => [document.activeElement.id, document.activeElement.selectionStart]), ['name', 2]);
      await p.fill('#age', '41'); await p.uncheck('#ok'); await p.check('#rL'); await p.selectOption('#color', 'blue'); await p.fill('#note', 'long note'); await t.soon();
      t.ok((await body(t)).startsWith('XYAda 41 false L blue long note'), await body(t));
      t.equal([await p.isChecked('#rL'), await p.isChecked('#rM'), await p.inputValue('#color')], [true, false, 'blue']);
    } },
  { name: 'the program can change an input', code: `
import bindweb
var text = "one"
ui "#out":
  input(id = "i", model = text)
  button("clear", id = "clear", on_click = (text = ""))
  p "[", text, "]"`,
    check: async (t) => {
      await t.page.fill('#i', 'two'); await t.soon(); t.equal(await t.page.evaluate(() => document.querySelector('p').textContent), '[two]');
      await t.page.click('#clear'); await t.soon(); t.equal([await t.page.inputValue('#i'), await t.page.evaluate(() => document.querySelector('p').textContent)], ['', '[]']);
    } },
  { name: 'elements stay the same elements', code: `
import bindweb
var n = 0
var items = @["a", "b", "c"]
ui "#out":
  p(id = "keep"): n
  ul:
    for x in items: li(x, key = x, class = {"odd": n mod 2 == 1})
proc shuffle() =
  items = @["c", "a", "d", "b"]
  inc n
onClick "#out": shuffle()`,
    check: async (t) => {
      await t.page.evaluate(() => { document.querySelectorAll('li').forEach((l) => { l.mark = l.textContent; }); document.getElementById('keep').mark = 1; });
      await t.page.click('#keep'); await t.soon();
      t.equal(await t.page.evaluate(() => [...document.querySelectorAll('li')].map((l) => [l.textContent, l.mark ?? null, l.className])), [['c', 'c', 'odd'], ['a', 'a', 'odd'], ['d', null, 'odd'], ['b', 'b', 'odd']]);
      t.equal(await t.page.evaluate(() => document.getElementById('keep').mark), 1);
    } },
  { name: 'loop handlers keep their own values', code: `
import bindweb
type T = ref object
  name: string
  done: bool
var list = @[T(name: "x"), T(name: "y"), T(name: "z")]
var log: seq[string]
ui "#out":
  for i, t in list:
    label:
      input(type = "checkbox", model = t.done, id = t.name)
      t.name, if t.done: "!" else: "?"
    for j in 0 .. 1:
      button($i & $j, id = "b" & $i & $j, on_click = log.add t.name & $j)
  p(id = "log"): $log`.replace(`      t.name, if t.done: "!" else: "?"`, `      t.name & (if t.done: "!" else: "?")`),
    check: async (t) => {
      await t.page.click('#b00'); await t.page.click('#b11'); await t.page.click('#b20'); await t.page.check('#y'); await t.soon();
      t.equal(await t.text('#log'), '@["x0", "y1", "z0"]'); t.ok((await body(t)).includes('y!') && (await body(t)).includes('x?'), await body(t));
    } },
  { name: 'async code updates the view', code: `
import bindweb
var state = "waiting"
ui "#out": p state
async:
  await sleep(0.4)
  state = "loading"
  let r = await fetch("/api/slow").text()
  state = r`,
    check: async (t) => {
      const shows = (text) => t.page.waitForFunction((x) => document.getElementById('out').innerText.trim() === x, text, { timeout: 5000, polling: 10 });
      for (const text of ['waiting', 'loading', 'slow answer']) await shows(text);        // in this order
    } },
  { name: 'a view where the script is', html: '', code: `
import bindweb
var n = 1
ui: p "here ", n
display "below"`, check: async (t) => { t.ok(/here 1/.test(await t.page.evaluate(() => document.body.innerText)), 'not shown'); } },
  { name: 'svg in a view', code: `
import bindweb
var r = 10
ui "#out":
  svg(viewBox = "0 0 100 100", width = 100):
    circle(id = "c", cx = 50, cy = 50, r = r, on_click = r += 5)
    text("hi", x = 10, y = 10)`,
    check: async (t) => { await t.page.click('#c'); await t.soon(); t.equal(await t.page.evaluate(() => [document.getElementById('c').r.baseVal.value, document.querySelector('text').namespaceURI]), [15, 'http://www.w3.org/2000/svg']); } },
  {
    name: 'fixed parts inside changing parts',
    html: '<main id="live"></main>',
    code: 'import bindweb\n',
    check: async (t) => {
      const seen = await t.page.evaluate(async () => {
        const app = document.createElement('main');
        app.innerHTML = '<form nim-submit="n += 1"><fieldset><button>Add <b>one</b></button></fieldset></form><ul><li nim-for="i in 1 .. n"><b>fixed</b> {{ i }}</li></ul><p nim-if="n > 1"><i>more</i></p><svg nim-width="n"><circle r="3"/><g nim-id="$n"><rect/></g></svg>';
        document.getElementById('test').append(app);
        const program = await bindweb.run('var n = 1', { apps: [app] });
        const look = () => app.innerHTML.replace(/<svg[\s\S]*/, '').replace(/<!--.*?-->/g, '').replace(/\s+/g, ' ');
        const first = look(), li = app.querySelector('li');
        app.querySelector('button').click();
        await new Promise((ok) => setTimeout(ok, 40));
        const second = [look(), li === app.querySelector('li')];
        program.stop();
        const svg = ['circle', 'rect'].map((x) => app.querySelector(x).namespaceURI);
        return [first, ...second, svg];
      });
      t.equal(seen.pop(), ['http://www.w3.org/2000/svg', 'http://www.w3.org/2000/svg'], 'pictures');
      t.equal(seen[0], '<form><fieldset><button>Add <b>one</b></button></fieldset></form><ul><li><b>fixed</b> 1</li></ul>', 'first');
      t.equal(seen[1], '<form><fieldset><button>Add <b>one</b></button></fieldset></form><ul><li><b>fixed</b> 1</li><li><b>fixed</b> 2</li></ul><p><i>more</i></p>', 'after a click');
      t.ok(seen[2], 'the first row is still the same element');
    },
  },
];
