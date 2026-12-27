const seen = (t) => t.page.evaluate(() => globalThis.linesAll.join('\n'));
export default [
  { name: 'fetch: text, data, types, errors', code: `
import bindweb
type City = object
  name: string
  people: int
async:
  let r = await fetch("/api/cities")
  echo r.status, " ", r.ok, " ", r.header("content-type")
  let data = await fetch("/api/cities").json()
  echo data.len, " ", data[0]["name"], " ", data[1].people.to(int) + 1
  let cities = await fetch("/api/cities").json(seq[City])
  for c in cities: echo c.name, " ", c.people
  let sent = await fetch("/api/cities", body = City(name: "Oslo", people: 7), verb = "PUT", headers = {"X-Extra": "yes"}).json()
  echo sent.verb, " ", sent.got, " ", sent["type"], " ", sent.extra
  let plain = await fetch("/api/cities", body = "just text").json()
  echo plain.verb, " ", plain.got
  try: echo await fetch("/api/gone").text()
  except HttpError as e: echo e.status, " ", e.msg.len > 20
  let gone = await fetch("/api/gone")
  echo gone.ok, " ", await gone.text()
  echo (await fetch("/api/big").text()).len
  let b = await fetch("/api/bytes").bytes()
  echo b.len, " ", ord(b[3]), " ", ord(b[4])
  try: discard await fetch("http://localhost:1/")
  except JsError as e: echo "no server: ", e.msg`,
    check: async (t) => { await t.soon(700); t.equal((await seen(t)).replace(/no server: .*/, 'no server'), `200 true application/json
2 Kyoto 350001
Kyoto 1440000
Nara 350000
PUT {"name":"Oslo","people":7} application/json yes
POST just text
404 true
false {"error":"no such thing"}
300003
6 255 0
no server`); } },
  { name: 'storage', code: `
import bindweb
type Todo = object
  title: string
  done: bool
storage.clear
echo "k" in storage, " [", storage["k"], "] ", storage.get("k", "none")
storage["k"] = "v"
echo "k" in storage, " ", storage["k"]
storage.save("todos", @[Todo(title: "a", done: true), Todo(title: "b")])
let back = storage.load("todos", newSeq[Todo]())
echo back.len, back[0].title, back[0].done
echo storage.load("nothing", 5), " ", storage.load("k", 7)
storage.save("n", 41)
echo storage.load("n", 0) + 1
storage.del "k"
echo "k" in storage`, echo: `false [] none
true v
2atrue
5 7
42
false` },
  { name: 'files: open and save', html: '<button id="open">open</button><button id="save">save</button>', code: `
import bindweb
onClick "#open":
  let f = await openFile(".txt")
  echo f.name, " ", f.content.len, " ", f.content
onClick "#save": saveFile("out.txt", "saved text")`,
    check: async (t) => {
      const [chooser] = await Promise.all([t.page.waitForEvent('filechooser'), t.page.click('#open')]);
      await chooser.setFiles({ name: 'in.txt', mimeType: 'text/plain', buffer: Buffer.from('héllo') }); await t.soon(100);
      t.equal(await seen(t), 'in.txt 6 héllo');
      const [download] = await Promise.all([t.page.waitForEvent('download'), t.page.click('#save')]);
      const { readFileSync } = await import('node:fs');
      t.equal([download.suggestedFilename(), readFileSync(await download.path(), 'utf8')], ['out.txt', 'saved text']);
    } },
  { name: 'display', code: `
import std/tables
import bindweb
type P = object
  name: string
  age: int
type Swatch = object
  color: string
proc toHtml(s: Swatch): Html = Html("<i style='color:" & s.color & "'>" & s.color & "</i>")
display "<b>text</b>", target = "#out"
display 42, 2.5, true, target = "#out"
display @[1, 2], target = "out"
display Html("<b>bold</b>"), target = "#out"
display html.button("press"), target = "#out"
display @[P(name: "Ada", age: 36), P(name: "Bob", age: 5)], target = "#out"
display (x: 1, y: "two"), target = "#out"
display {"k": 1, "l": 2}.toOrderedTable, target = "#out"
display Swatch(color: "red"), target = "#out"
display window.JSON.parse("{\\"a\\":1}"), target = "#out"`,
    check: async (t) => {
      t.equal(await t.page.evaluate(() => [...document.querySelectorAll('#out > .bw-shown')].map((e) => e.innerHTML)), [
        '&lt;b&gt;text&lt;/b&gt;', '422.5true', '@[1, 2]', '<b>bold</b>', '<button>press</button>',
        '<table class="bw-table"><tr><th>name</th><th>age</th></tr><tr><td>Ada</td><td>36</td></tr><tr><td>Bob</td><td>5</td></tr></table>',
        '<table class="bw-table"><tr><th>x</th><td>1</td></tr><tr><th>y</th><td>two</td></tr></table>',
        '<table class="bw-table"><tr><th>k</th><td>1</td></tr><tr><th>l</th><td>2</td></tr></table>',
        '<i style="color:red">red</i>', '{"a":1}']);
      const r = await t.run('import bindweb\ndisplay "a", target = "#out"\ndisplay "b", target = "#out", append = false');
      t.equal(await t.page.evaluate(() => document.getElementById('out').innerText.trim()), 'b'); t.ok(r.ok, 'second run failed');
    } },
];
