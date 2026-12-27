export default [
  { name: 'echo', code: 'echo "hello ", 1 + 1', echo: 'hello 2' },
  { name: 'values both ways', code: `
import bindweb
window.a = 5
window.b = "text äöü 日本"
window.c = true
window.d = 2.5
window.e = @[1, 2, 3]
window.f = (name: "Ada", born: 1815)
window.g = @["x", "y"]
echo window.a.to(int) + 1, " ", window.b.to(string), " ", window.c.to(bool), " ", window.d.to(float) * 2
echo window.e, " ", window.f, " ", window.g[1], " ", window.e.len
echo window.nothere, " ", window.nothere.isNone, " ", null, " ", undefined
echo window.e.to(seq[int])[2], " ", window.f.name, " ", window.f["born"]
type P = object
  name: string
  born: int
let p = window.f.to(P)
echo p.name, p.born`, echo: `6 text äöü 日本 true 5.0
[1,2,3] {"name":"Ada","born":1815} y 3
undefined true null undefined
3 Ada 1815
Ada1815` },
  { name: 'calls, new, methods', code: `
import bindweb
let d = window.Date.new(2026, 0, 15)
echo d.getFullYear(), " ", d.getMonth().to(int) + 1
echo window.Math.max(3, 9, 4), " ", window.parseInt("42abc").to(int)
echo window.JSON.stringify((a: @[1, 2], b: "q"))
let m = window.Map.new()
m.set("k", 7)
echo m.get("k"), " ", m.size, " ", m.has("z")
echo window.Array.from(@[3, 1, 2]).sort()
echo window.String.fromCharCode(72, 105)`, echo: `2026 1
9 42
{"a":[1,2],"b":"q"}
7 1 false
[1,2,3]
Hi`, fails: false },
  { name: 'callbacks with arguments and results', code: `
import bindweb
let doubled = @[1, 2, 3].toJs.map(proc (x: int): int = x * 2)
echo doubled
let sum = @[1, 2, 3, 4].toJs.reduce(proc (a, b: int): int = a + b, 0)
echo sum
var seen: seq[string]
@["a", "b"].toJs.forEach(proc (s: string; i: int) = seen.add s & $i)
echo seen
window.fromNim = proc (a: string): string = "got " & a
echo window.fromNim("it")
echo window.eval("fromNim('js')")`, echo: `[2,4,6]
10
@["a0", "b1"]
got it
got js` },
  { name: 'errors from JavaScript can be caught', code: `
import bindweb
try: discard window.nothere.foo
except JsError as e: echo e.msg
try: window.nofunc(1)
except JsError as e: echo e.msg
try: window.JSON.parse("{bad")
except JsError as e: echo e.value.name
try: echo window.nothere.to(int)
except JsError as e: echo e.msg`, echo: `TypeError: Cannot read "foo" of undefined
TypeError: "nofunc" is not a function
SyntaxError
expected a number, but this value is undefined` },
  { name: 'loops over arrays, objects, sets', code: `
import bindweb
for x in window.eval("[1,'two',3]"): echo x
for k, v in window.eval("({a: 1, b: 2})"): echo k, "=", v
for x in window.Set.new(@[5, 5, 6]): echo x
echo "a" in window.eval("({a: 1})"), " ", "z" in window.eval("({a: 1})")
echo window.eval("({a: 1, b: 2})").keys`, echo: `1
two
3
a=1
b=2
5
6
true false
@["a", "b"]` },
  { name: 'options, tables, enums, nested objects', code: `
import std/[options, tables]
import bindweb
type
  Size = enum small, large
  Item = object
    size: Size
    tags: seq[string]
    note: Option[string]
  Box = ref object
    items: seq[Item]
let b = Box(items: @[Item(size: large, tags: @["a"], note: some("hi")), Item()])
echo toJs(b)
echo toJs({"x": 1, "y": 2}.toOrderedTable)
let back = toJs(b).to(Box)
echo back.items.len, back.items[0].size, back.items[0].tags`, echo: `{"items":[{"size":"large","tags":["a"],"note":"hi"},{"size":"small","tags":[],"note":null}]}
{"x":1,"y":2}
2large@["a"]` },
  { name: 'handles are given back', code: `
import bindweb
for i in 0 ..< 5000:
  let o = window.Object.new()
  o.x = i
  discard o.x.to(int)
echo "done"`, echo: 'done', check: async (t) => { const n = await t.page.evaluate(() => program.runtime.handles()); t.ok(n < 60, `${n} handles are still in use`); } },
  { name: 'long texts and bytes', code: `
import std/strutils
import bindweb
let s = "abc😀".repeat(40_000)
window.big = s
echo window.big.length, " ", window.big.to(string).len, " ", window.big.to(string) == s
window.raw = Bytes("\\x00\\x01\\xff")
echo window.raw.length, " ", window.raw[2], " ", window.raw.bytes.len`, echo: `200000 280000 true
3 255 3` },
  { name: 'JavaScript names that are also types of Nim', code: `
import bindweb
let e = window.Event.new("tea")
echo e.type.to(string), " ", window.Element.name.to(string), " ", window.Storage.name.to(string)
async:
  echo (await window.Response.new("abc").text()).to(string)
type Mine = object
  js: JsValue
let r = Response(js: window.Response.new("x", (status: 201)))
echo r.status`,
    check: async (t) => { await t.soon(100); t.equal(await t.page.evaluate(() => globalThis.linesAll.join()), 'tea Element Storage,201,abc'); } },
];
