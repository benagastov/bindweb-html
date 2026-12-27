// Nim's standard library, really used, in the page.
export default [
  { name: 'strutils, strformat, sequtils, algorithm, sugar', code: `
import std/[strutils, strformat, sequtils, algorithm, sugar]
echo "a,b,c".split(","), " ", "  x ".strip, " ", "Hello".toUpperAscii, " ", "x".repeat(3), " ", join(@["a", "b"], "-")
let price = 3.14159
echo fmt"{price:.2f} {price:>8.1f}| {42:05d} {255:#x}|", &" {1 + 1}"
echo formatFloat(1234.5678, ffDecimal, 2), " ", insertSep($1234567, ','), " ", parseFloat("2.50"), " ", 1e21, " ", 0.1 + 0.2
var s = @[3, 1, 2]
s.sort(SortOrder.Descending)
echo s, " ", s.map(x => x * 2), " ", s.filterIt(it > 1), " ", s.foldl(a + b), " ", collect(for i in 0 .. 3: i * i)
echo sorted(@["b", "a"]), " ", zip(@[1, 2], @["x", "y"]), " ", s.anyIt(it == 3)`, echo: `@["a", "b", "c"] x HELLO xxx a-b
3.14      3.1| 00042 0xff| 2
1234.57 1,234,567 2.5 1e+21 0.3
@[3, 2, 1] @[6, 4, 2] @[3, 2] 6 @[0, 1, 4, 9]
@["a", "b"] @[(1, "x"), (2, "y")] true` },
  { name: 'tables, sets, json, options', code: `
import std/[tables, sets, json, options]
var t = {"a": 1, "b": 2}.toTable
t["c"] = 3
echo t["c"], " ", t.len, " ", "z" in t, " ", t.getOrDefault("z", 9)
try: echo t["zz"]
except KeyError as e: echo e.msg
let j = parseJson("""{"name": "Ada", "tags": ["x", "y"], "n": 1.5}""")
echo j["name"].getStr, " ", j["tags"].len, " ", j["n"].getFloat, " ", %*{"k": [1, 2, nil]}
type P = object
  name: string
  n: float
echo j.to(P)
echo toHashSet([1, 2, 2]).len, " ", some(5), " ", none(int).isNone
echo pretty(%*{"a": 1})`, echo: `3 3 false 9
key not found: zz
Ada 2 1.5 {"k":[1,2,null]}
(name: "Ada", n: 1.5)
2 some(5) true
{
  "a": 1
}` },
  { name: 'math, random, bitops, complex, stats', code: `
import std/[math, random, stats, complex, rationals]
echo sqrt(2.0), " ", sin(PI / 6).round(3), " ", 7 div 2, " ", 7 mod 2, " ", floor(-1.5), " ", 2 ^ 10, " ", pow(2.0, 0.5).round(4), " ", gcd(12, 18)
echo round(2.5), " ", 1 / 0, " ", NaN, " ", int.high, " ", int64.high
randomize(42)
var ok = true
for i in 0 .. 99: (let r = rand(1 .. 6); if r < 1 or r > 6: ok = false)
echo ok, " ", sample([7, 7])
echo mean(@[1.0, 2.0, 3.0]), " ", complex(1.0, 2.0) * complex(0.0, 1.0), " ", 1 // 3 + 1 // 6`, echo: `1.414213562373095 0.5 3 1 -2.0 1024 1.4142 6
3.0 inf nan 2147483647 9223372036854775807
true 7
2.0 (-2.0, 1.0) 1/2` },
  { name: 'times in the visitor\'s time zone', code: `
import std/[times, monotimes]
let t = dateTime(2026, mMar, 5, 14, 30, 0, zone = utc())
echo t.format("yyyy-MM-dd HH:mm"), " ", t.weekday, " ", (t + 3.days).format("d MMM"), " ", t.toTime.toUnix
echo t.local.format("yyyy-MM-dd HH:mm zzz")
let n = now()
echo n.year >= 2026, " ", getMonoTime() <= getMonoTime()
echo parse("2026-12-24", "yyyy-MM-dd").yearday
echo between(dateTime(2026, mJan, 1), dateTime(2026, mFeb, 3))`, check: async (t) => {
    const s = await t.page.evaluate(() => globalThis.linesAll);
    t.equal([s[0], s[2], s[3]], ['2026-03-05 14:30 Thursday 8 Mar 1772721000', 'true true', '357']);
    t.equal(s[1], '2026-03-05 23:30 +09:00');
  } },
  { name: 'files and folders in memory', code: `
import std/[os, strutils, streams]
writeFile("notes.txt", "line 1\\nline 2\\n")
echo readFile("notes.txt").splitLines.len, " ", fileExists("notes.txt"), " ", getFileSize("notes.txt")
createDir("a/b")
writeFile("a/b/c.txt", "x")
for kind, path in walkDir("a"): echo kind, " ", path
for path in walkDirRec("."): echo path
let f = open("notes.txt", fmAppend)
f.writeLine "line 3"
f.close
for l in lines("notes.txt"): echo l
removeFile("notes.txt")
echo fileExists("notes.txt"), " ", dirExists("a"), " ", "a/b/c.txt".splitFile.name, " ", "x" / "y"
try: discard readFile("gone.txt")
except IOError as e: echo e.msg
var s = newStringStream("abc")
echo s.readChar, s.readAll`, echo: `3 true 14
pcDir a/b
./notes.txt
./a/b/c.txt
line 1
line 2
line 3
false true c x/y
cannot open: gone.txt
abc` },
  { name: 'text tools', code: `
import std/[unicode, uri, base64, strscans, parsecsv, streams, pegs, wordwrap, xmltree, xmlparser, htmlgen, parseutils]
echo "日本語".runeLen, " ", "ÄÖ".toLower, " ", "abc".reversed, " ", encodeUrl("a b&c"), " ", parseUri("https://a.b/c?d=1").query, " ", decode(encode("héllo"))
var name: string; var n: int
echo scanf("item 42", "$w $i", name, n), " ", name, n
var p: CsvParser
p.open(newStringStream("a,b\\n1,\\"x,y\\"\\n"), "t.csv")
p.readHeaderRow()
while p.readRow(): echo p.rowEntry("b")
echo "a1b22".findAll(peg"\\d+"), " ", "one two three".wrapWords(7).len
echo parseXml("<a><b>t</b></a>").child("b").innerText, " ", h1("x"), " ", br()
var k: int
echo parseInt("77 x", k), k`, echo: `3 äö cba a+b%26c d=1 héllo
true item42
x,y
@["1", "22"] 13
t <h1>x</h1> <br />
277` },
  { name: 'classes, methods, exceptions, iterators, generics, closures', code: `
type
  Animal = ref object of RootObj
    name: string
  Dog = ref object of Animal
method speak(a: Animal): string {.base.} = a.name & " makes a sound"
method speak(d: Dog): string = d.name & " barks"
let zoo: seq[Animal] = @[Animal(name: "It"), Dog(name: "Rex")]
for a in zoo: echo a.speak
iterator countTo(n: int): int =
  for i in 1 .. n: yield i
proc counter(): proc (): int =
  var n = 0
  result = proc (): int = (inc n; n)
let c = counter()
discard c()
echo c()
proc most[T](a, b: T): T = (if a > b: a else: b)
echo most("a", "b"), most(1, 2)
try:
  try: raise newException(ValueError, "inner")
  finally: echo "finally"
except CatchableError as e: echo e.name, " ", e.msg
var total = 0
for i in countTo(4): total += i
echo total, " ", (block: (var x = 5; x * 2))
try: echo [1, 2, 3][total]
except IndexDefect as e: echo e.msg
let z = 0
try: echo 5 div z
except DivByZeroDefect as e: echo e.msg
echo high(int) - 1 + 1
try: echo high(int) + total
except OverflowDefect as e: echo e.msg`, echo: `It makes a sound
Rex barks
2
b2
finally
ValueError inner
10 10
index 10 not in 0 .. 2
division by zero
2147483647
over- or underflow` },
  { name: 'unittest and logging', code: `
import std/[unittest, logging]
addHandler(newConsoleLogger())
info "logged"
suite "maths":
  test "works": check 1 + 1 == 2`, check: async (t) => { const s = await t.page.evaluate(() => globalThis.linesAll.join('|')); t.ok(/INFO logged/.test(s) && /\[OK\].*works/.test(s), s); } },
];
export const setup = { context: { timezoneId: 'Asia/Tokyo' } };
