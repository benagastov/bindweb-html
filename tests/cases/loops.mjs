// Closures made in loops and blocks: each turn has its own variables, and they
// live as long as something uses them.
const buttons = '<div id="list"></div><p id="out"></p>';
const clickAll = async (t) => { await t.page.evaluate(() => { globalThis.linesAll.length = 0; for (const b of document.querySelectorAll('#list button')) b.click(); }); await t.soon(); return t.page.evaluate(() => globalThis.linesAll.join('\n')); };

export default [
  {
    name: 'a button for every item', html: buttons,
    code: `
import bindweb
for name in ["Ada", "Alan", "Grace"]:
  let label = "You chose " & name
  let button = html.button(name)
  page["#list"].add button
  button.onClick: echo label, " (", name, ", ", button.text, ")"
`,
    check: async (t) => t.equal(await clickAll(t), 'You chose Ada (Ada, Ada)\nYou chose Alan (Alan, Alan)\nYou chose Grace (Grace, Grace)'),
  },
  {
    name: 'a variable per turn, shared by two handlers', html: buttons,
    code: `
import bindweb
for i in 1 .. 2:
  var count = i * 10
  let plus = html.button("+")
  let minus = html.button("-")
  page["#list"].add plus, minus
  plus.onClick: (count += 1; echo i, ": ", count)
  minus.onClick: (count -= 1; echo i, ": ", count)
  count += 5
`,
    check: async (t) => { t.equal(await clickAll(t), '1: 16\n1: 15\n2: 26\n2: 25'); t.equal(await clickAll(t), '1: 16\n1: 15\n2: 26\n2: 25'); },
  },
  {
    name: 'in a proc, with pairs, tuples and tables', html: buttons,
    code: `
import bindweb
import std/tables
proc add(text: string; run: proc ()) =
  let b = html.button(text)
  page["#list"].add b
  b.onClick: run()
proc fill(names: seq[string]) =
  for i, name in names:
    let text = $i & name
    add(text, proc () = echo i, name, text)
  for (a, b) in @[(1, "x"), (2, "y")]:
    add(b, proc () = echo a, b)
  for k, v in {"one": 1, "two": 2}.toOrderedTable:
    add(k, proc () = echo k, v)
fill(@["Ada", "Alan"])
`,
    check: async (t) => t.equal(await clickAll(t), '0Ada0Ada\n1Alan1Alan\n1x\n2y\none1\ntwo2'),
  },
  {
    name: 'break and continue still work',
    code: `
var fs: seq[proc (): string]
for i in 1 .. 9:
  if i == 2: continue
  if i == 6: break
  let s = "n" & $i
  fs.add proc (): string = s
  if i mod 2 == 1: continue
  fs.add proc (): string = s & "!"
for f in fs: echo f()
var n = 0
while true:
  inc n
  let k = n * n
  if n == 2: continue
  if k > 20: break
  fs = @[proc (): string = $k]
echo n, " ", fs[0]()
block outer:
  for a in 1 .. 3:
    for b in 1 .. 3:
      let text = $a & $b
      if a == 2 and b == 2: break outer
      fs.add proc (): string = text
for f in fs: echo f()
`,
    echo: 'n1\nn3\nn4\nn4!\nn5\n5 16\n16\n11\n12\n13\n21',
  },
  {
    name: 'nested loops, blocks and branches',
    code: `
var fs: seq[proc (): string]
for row in 1 .. 2:
  let head = "row " & $row
  for col in ["a", "b"]:
    if col == "b" or row == 1:
      let cell = head & col
      fs.add proc (): string = cell & "/" & head & "/" & $row
    block:
      let more = col & "!"
      if row == 2: (block: fs.add proc (): string = more)
block:
  let alone = "in a " & "block"
  var hits = 0
  fs.add proc (): string = (inc hits; alone & $hits)
if fs.len > 3:
  let branch = "in a " & "branch"
  fs.add proc (): string = branch
case fs.len
of 0: discard
else:
  let other = "in a " & "case"
  fs.add proc (): string = other
var filler: seq[string]
for i in 1 .. 200: filler.add "filler " & $i
for f in fs: echo f()
echo fs[^3]()
`,
    echo: 'row 1a/row 1/1\nrow 1b/row 1/1\na!\nrow 2b/row 2/2\nb!\nin a block1\nin a branch\nin a case\nin a block2',
  },
  {
    name: 'where a loop has to stay as it is',
    code: `
import std/[sequtils, sugar]
proc first(names: seq[string]): string =
  for n in names:
    let found = names.anyIt(it == n & "!") or names.filter(proc (x: string): bool = x.len > 3).len > 0
    if found: return n
  "none"
proc collect(into: var seq[string]; names: openArray[string]) =
  for n in names:
    let make = proc (x: string): string = x & "."
    into.add make(n)
proc total(xs: seq[int]): int =
  for x in xs:
    let twice = proc (y: int): int = 2 * y
    result += twice(x)
iterator marked(xs: seq[string]): string =
  for x in xs:
    let f = proc (s: string): string = "*" & s
    yield f(x)
var list: seq[string]
collect(list, ["a", "b"])
echo first(@["ab", "abcd"]), " ", list, " ", total(@[1, 2, 3]), " ", toSeq(marked(@["p", "q"]))
type Item = object
  name: string
var items = @[Item(name: "a"), Item(name: "b")]
var log: seq[string]
for item in items.mitems:
  item.name.add "+"
  let note = proc () = log.add "seen"
  note()
echo items, " ", log.len
echo collect(newSeq, for x in 1 .. 3: (let y = x; () => y * 10)).mapIt(it())
`,
    echo: '@["a.", "b."] 12 @["*p", "*q"]\n'.replace(/^/, 'ab ') + '@[(name: "a+"), (name: "b+")] 2\n@[30, 30, 30]',
  },
  {
    name: 'return from a loop with closures',
    code: `
var fs: seq[proc (): string]
proc has(names: seq[string]; wanted: string): bool =
  for i, n in names:
    let text = $i & n
    fs.add proc (): string = text
    if n == wanted: return true
    for c in n:
      let deep = n & c
      fs.add proc (): string = deep
      if c == '!': return
  false
proc stop(names: seq[string]) =
  for n in names:
    if n == "": return
    fs.add proc (): string = "stop " & n
  fs.add proc (): string = "end"
echo has(@["a", "b", "c"], "b"), has(@["x!"], "y"), has(@["z"], "y")
stop(@["1", "", "2"])
stop(@["3"])
for f in fs: stdout.write f(), " "
echo ""
proc find(names: seq[string]): string =
  for n in names:
    let check = proc (x: string): bool = x == n
    if check("b"): return n & "?"
echo find(@["a", "b"])
proc every(names: seq[string]): seq[proc (): string] =
  for i, n in names:
    let nr = "no. " & $i
    result.add proc (): string = nr & n
    if result.len == 2: return
proc fill(list: var seq[string]; names: openArray[string]) =
  for n in names:
    let f = proc (): string = n & names2
    list.add f()
func doubled(xs: seq[int]): seq[int] =
  for x in xs:
    let f = proc (): int = 2 * x
    result.add f()
proc twice[T](xs: openArray[T]): seq[proc (): T] =
  for x in xs:
    let y = x & x
    result.add proc (): T = y
proc last(xs: seq[string]): string {.raises: [].} =
  for x in xs:
    let f = proc (): string {.raises: [].} = x & "$"
    result = f()
for f in every(@["a", "b", "c"]): stdout.write f(), " "
var list = @["x"]
list.fill(["y", "z"])
echo list, doubled(@[1, 2]), twice(["o", "p"])[0](), last(@["q", "r"])
`.replace('proc every(', 'let names2 = "+"\nproc every('),
    echo: 'truefalsefalse\n0a aa 1b 0x! x!x x!! 0z zz stop 1 stop 3 end \nb?\nno. 0a no. 1b @["x", "y+", "z+"]@[2, 4]oor$',
  },
  {
    name: 'loops from templates and in generic procs',
    code: `
var fs: seq[proc (): string]
template each(list, body: untyped) =
  for item in list:
    let it {.inject.} = item
    body
template keep(list: untyped) =
  for thing in list:
    let copy = "<" & $thing & ">"
    fs.add proc (): string = copy & $thing
each(["a", "b"]):
  let s = it & it
  fs.add proc (): string = s
keep([1, 2])
proc many[T](xs: openArray[T]): seq[proc (): string] =
  var out2: seq[proc (): string]
  let copy = @xs
  for i, x in copy:
    let text = $i & "=" & $x
    out2.add proc (): string = text
  out2
fs.add many([1.5, 2.5])
fs.add many(["s"])
for f in fs: echo f()
`,
    echo: 'aa\nbb\n<1>1\n<2>2\n0=1.5\n1=2.5\n0=s',
  },
  {
    name: 'closures that a template or macro makes', html: buttons,
    code: `
import bindweb
var fs: seq[proc (): string]
template keep(x: untyped) = fs.add(proc (): string = x)
template keepTwice(x: untyped) = (keep x; keep x & "'")
for n in ["a", "b"]:
  let s = n & "1"
  keepTwice s
for f in fs: stdout.write f(), " "
echo ""
type Item = ref object
  on: bool
var items = @[Item(), Item()]
for i, item in items:
  let row = page["#list"]
  row.build: input(type = "checkbox", model = item.on)
page.onChange: echo items[0].on, items[1].on
`,
    echo: "a1 a1' b1 b1' ",
    check: async (t) => { await t.page.evaluate(() => { globalThis.linesAll.length = 0; document.querySelectorAll('#list input')[1].click(); }); await t.soon(); t.equal(await t.page.evaluate(() => globalThis.linesAll.join()), 'falsetrue'); },
  },
  {
    name: 'plain loops stay fast',
    code: `
import std/monotimes, std/times
var a = newSeq[float](200_000)
template at(i: int): float = a[i]
let t0 = getMonoTime()
var sum = 0.0
for turn in 1 .. 50:
  for i in 0 ..< a.len:
    a[i] = at(i) + float(i mod 7)
    sum += a[i]
let ms = (getMonoTime() - t0).inMilliseconds
echo sum
doAssert ms < 4000, "took " & $ms & " ms"
`,
    echo: '764992350.0',
  },
  {
    name: 'what is not captured is let go',
    code: `
type Noisy = object
  name: string
proc \`=destroy\`(x: Noisy) =
  if x.name.len > 0: echo "gone ", x.name
  \`=destroy\`(x.name)
for i in 1 .. 2:
  let a = Noisy(name: "loop " & $i)
  echo a.name
proc f() =
  for i in 3 .. 4:
    let b = Noisy(name: "turn " & $i)
    let g = proc () = echo "uses ", b.name
    g()
f()
echo "end"
`,
    echo: 'loop 1\ngone loop 1\nloop 2\ngone loop 2\nuses turn 3\ngone turn 3\nuses turn 4\ngone turn 4\nend',
  },
];
