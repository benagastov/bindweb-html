// Live views in HTML: every attribute that docs/pages/attributes.md describes.
export const setup = { own: true };

const html = (url) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>x</title><script src="${url}/dist/bindweb.js"></script></head><body>
<button id="outside" nim-click="n += 1" nim-on-ping="log.add &quot;ping&quot;">n</button>
<main nim-app>
  <p id="values" class="a {{ kind }} b" title="n is {{ n }}">{{ n }} {{ name }} {{ code }} {{ Html(code) }} {{ made }} {{ color }}</p>
  <p id="fill" nim-text="name"></p><p id="raw" nim-html="code"></p>
  <p id="cond"><b nim-if="n > 5">many</b> <b nim-elif="n > 1">some</b>
    <b nim-else>few</b></p>
  <ul id="list"><li nim-for="i, t in things" nim-key="t.id" nim-if="t.show" nim-class="on: t.on, odd: i mod 2 == 1" nim-data-id="t.id">{{ i }}{{ t.name }}<input nim-model="t.name"><input type="checkbox" nim-model="t.on"><button nim-click="things.delete i">x</button></li></ul>
  <p id="table"><template nim-for="key, value in table"><i>{{ key }}</i><u>{{ value }}</u></template></p>
  <p id="range"><i nim-for="i in 1 .. 3">{{ i }}</i><i nim-for="c in Color">{{ c }}</i></p>
  <p id="hide" nim-show="n > 1">shown</p>
  <p id="look" class="fixed" nim-class="kind & &quot; more&quot;" style="margin: 1px" nim-style="color: tint, width: $(n * 10) &amp; &quot;px&quot;">look</p>
  <a id="link" nim-href="&quot;/x/&quot; & name" nim-aria-label="name" nim-attr-title="kind" nim-hidden="n > 100">link</a>
  <input id="text" nim-model="name"><input id="int" type="number" nim-model="n"><input id="float" type="number" step="0.1" nim-model="size"><textarea id="area" nim-model="code"></textarea>
  <select id="select" nim-model="color"><option nim-for="c in Color" nim-value="c">{{ c }}</option></select>
  <label nim-for="c in Color"><input type="radio" name="r" nim-value="c" nim-model="color"></label>
  <button id="busy" nim-disabled="n mod 2 == 0" nim-click="n += 1">odd only</button>
  <button id="name" nim-click="plain">proc</button><button id="args" nim-click="full">proc with event</button>
  <button id="steps" nim-click="n = 10; name = &quot;ten&quot;">steps</button>
  <button id="wait" nim-click="n = 20; await sleep(0.5); n = 21">wait</button>
  <div id="box" nim-click="log.add &quot;box&quot;" nim-dblclick.self="log.add &quot;self&quot;"><button id="stop" nim-click.stop.once="log.add &quot;once&quot;">stop</button></div>
  <a id="go" href="#gone" nim-click.prevent="log.add &quot;go&quot;">go</a>
  <form id="form" nim-submit="log.add &quot;sent&quot;"><input id="key" nim-keydown.enter="log.add &quot;enter&quot;" nim-keydown.ctrl+s="log.add &quot;save&quot;" nim-keydown.escape.window="log.add &quot;esc&quot;"><button>send</button></form>
  <svg nim-viewBox="&quot;0 0 &quot; & $n & &quot; 5&quot;"><circle nim-r="n"/><rect width="1" height="1"/></svg>
  <p id="both"><input id="b1" nim-model="word" nim-input="echoed = word &amp; &quot;!&quot;"><input id="b2" type="checkbox" nim-model="yes" nim-change="echoed = $yes">{{ echoed }}</p>
  <p id="log">{{ $log }}</p>
</main>
<script type="nim">
  import bindweb
  import std/tables
  type
    Color = enum red, green = "deep green", blue
    Thing = ref object
      id: int
      name: string
      on, show: bool
  var n = 0
  var name = "Ada"
  var kind = "big"
  var tint = "red"
  var size = 1.5
  var code = "<b>x</b>"
  var color = green
  var things = @[Thing(id: 7, name: "a", show: true), Thing(id: 8, name: "b", on: true, show: true), Thing(id: 9, name: "c")]
  var table = {"k": 1, "l": 2}.toOrderedTable
  var log: seq[string]
  var word, echoed = ""
  var yes = false
  let made = html.em("made")
  proc plain() = n = 100
  proc full(e: Event; el: Element) = log.add e.name & el.id
</script></body></html>`;

export default [{
  name: 'every attribute',
  check: async (t) => {
    const { page } = t, log = [];
    page.on('pageerror', (e) => log.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location().url)) log.push(m.text()); });
    await page.route('**/live-test.html', (r) => r.fulfill({ body: html(t.url), contentType: 'text/html' }));
    await page.goto(`${t.url}/live-test.html`);
    await page.waitForFunction(() => document.documentElement.dataset.bindweb);
    const get = (id) => page.evaluate((i) => document.getElementById(i).innerHTML.replace(/<!--.*?-->/g, '').replace(/\s+/g, ' ').trim(), id);
    const text = (id) => page.evaluate((i) => document.getElementById(i).textContent.replace(/\s+/g, ' ').trim(), id);
    const attr = (id, a) => page.getAttribute(`#${id}`, a);
    const n = () => page.evaluate(() => document.getElementById('values').title);

    t.equal(await get('values'), '0 Ada &lt;b&gt;x&lt;/b&gt; <b>x</b> <em>made</em> deep green', 'values');
    t.equal([await attr('values', 'class'), await attr('values', 'title')], ['a big b', 'n is 0'], 'values in attributes');
    t.equal([await get('fill'), await get('raw'), await text('cond'), await text('table'), await text('range')], ['Ada', '<b>x</b>', 'few', 'k1l2', '123reddeep greenblue'], 'fill, conditions, loops');
    t.equal(await page.evaluate(() => [...document.querySelectorAll('#list li')].map((l) => [l.textContent, l.className, l.dataset.id])), [['0ax', '', '7'], ['1bx', 'on odd', '8']], 'list');
    t.equal([await page.isVisible('#hide'), await attr('look', 'class'), await page.evaluate(() => { const s = document.getElementById('look').style; return [s.margin, s.color, s.width]; })], [false, 'fixed big more', ['1px', 'red', '0px']], 'looks');
    t.equal([await attr('link', 'href'), await attr('link', 'aria-label'), await attr('link', 'title'), await attr('link', 'hidden')], ['/x/Ada', 'Ada', 'big', null], 'attributes');
    t.equal(await page.evaluate(() => [document.querySelector('svg').getAttribute('viewBox'), document.querySelector('circle').getAttribute('r'), document.querySelector('rect').namespaceURI]), ['0 0 0 5', '0', 'http://www.w3.org/2000/svg'], 'svg');
    t.equal([await page.inputValue('#int'), await page.inputValue('#float'), await page.inputValue('#select'), await page.evaluate(() => [...document.querySelectorAll('[type=radio]')].map((r) => r.checked))], ['0', '1.5', 'deep green', [false, true, false]], 'inputs');

    await page.click('#outside'); await page.click('#outside'); await t.soon();
    t.equal([await n(), await text('cond'), await page.isVisible('#hide'), await page.isDisabled('#busy')], ['n is 2', 'some', true, true], 'after two clicks outside');
    await page.fill('#int', '7'); await page.click('#busy'); await t.soon();
    t.equal([await n(), await text('cond')], ['n is 8', 'many'], 'number input, button');
    await page.fill('#text', 'Bob'); await page.fill('#area', '<i>y</i>'); await page.selectOption('#select', 'blue'); await t.soon();
    t.equal([await get('fill'), await get('raw'), (await text('values')).split(' ').pop(), await page.evaluate(() => [...document.querySelectorAll('[type=radio]')].findIndex((r) => r.checked))], ['Bob', '<i>y</i>', 'blue', 2], 'text, area, select');
    await page.locator('[type=radio]').first().check(); await t.soon();
    t.equal(await page.inputValue('#select'), 'red', 'radio');
    await page.locator('#list li input').first().fill('zz'); await page.locator('#list [type=checkbox]').first().check(); await t.soon();
    t.equal(await page.evaluate(() => [...document.querySelectorAll('#list li')].map((l) => [l.textContent, l.className])), [['0zzx', 'on'], ['1bx', 'on odd']], 'items of the list');
    await page.locator('#list button').first().click(); await t.soon();
    t.equal(await page.evaluate(() => [...document.querySelectorAll('#list li')].map((l) => [l.textContent, l.dataset.id])), [['0bx', '8']], 'removed');
    await page.click('#name'); await t.soon(); t.equal(await n(), 'n is 100', 'a proc by name');
    await page.click('#steps'); await t.soon(); t.equal([await n(), await get('fill')], ['n is 10', 'ten'], 'several steps');
    await page.click('#wait'); await t.soon(20); const during = await n(); await t.soon(700); t.equal([during, await n()], ['n is 20', 'n is 21'], 'await');

    await page.fill('#b1', 'hi'); await t.soon(); const one = await text('both'); await page.check('#b2'); await t.soon();
    t.equal([one, await text('both')], ['hi!', 'true'], 'model and event on one input');

    await page.click('#args'); await page.click('#stop'); await page.click('#stop'); await page.locator('#box').dblclick({ position: { x: 300, y: 5 } }); await page.click('#go');
    await page.evaluate(() => document.getElementById('outside').dispatchEvent(new Event('ping', { bubbles: true })));
    await page.click('#key'); await page.keyboard.press('Control+s'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape'); await t.soon();
    t.equal(await text('log'), '@["clickargs", "once", "box", "box", "box", "self", "go", "ping", "save", "enter", "sent", "esc"]', 'events');
    t.equal(await page.evaluate(() => location.hash), '', 'prevented link');
    t.equal(log, [], 'errors');
  },
}];
