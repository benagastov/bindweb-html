---
title: Nim in ten minutes
summary: Enough Nim to write pages. If you know Python or JavaScript, most of it will look familiar.
---
Nim uses indentation instead of brackets, like Python. It checks types before the program runs, like TypeScript. And it is compiled, so it is fast. Every example here can be changed and run.

## Values

```nim run name=values.nim
let name = "Ada"          # never changes
var age = 36              # may change
const pi2 = 6.283         # known before the program runs

age += 1
echo name, " is ", age, " and ", age / 10, " decades old"
echo "Twice pi: ", pi2
```

`echo` prints. You rarely write types, because Nim sees that `age` is an `int`. Once a variable has a type, it keeps it.

| Type | Examples | |
|---|---|---|
| `int` | `42`, `1_000_000` | whole numbers, up to about 2 billion |
| `float` | `3.14`, `1e6` | numbers with a point |
| `string` | `"text"` | text |
| `bool` | `true`, `false` | yes or no |
| `char` | `'a'` | one byte of a text |

Numbers of different kinds do not mix by themselves: `float(age) * 1.5` turns one into the other. `$age` makes a text from any value, and `parseInt("42")` from `std/strutils` goes back.

## Text

```nim run name=text.nim
import std/[strutils, strformat]

let word = "tea"
echo "Green " & word                  # joins texts
echo fmt"{word} has {word.len} letters, {3.14159:.2f}"
echo word.toUpperAscii, " ", word.repeat(2), " ", "a,b,c".split(",")
echo word[0], " ", word[0 .. 1], " ", word[^1]      # ^1 is the last one
echo """Several
lines"""
```

## Decisions and loops

```nim run name=loops.nim
let hour = 15
if hour < 12: echo "Good morning"
elif hour < 18: echo "Good afternoon"
else: echo "Good evening"

for i in 1 .. 3: echo i               # 1, 2, 3
for i in 0 ..< 3: stdout.write i, " " # 0 1 2: ..< leaves out the end
echo ""

var n = 10
while n > 0:
  n -= 4
  if n == 2: continue
  echo "n is ", n

case hour
of 0 .. 5: echo "night"
of 6, 7, 8: echo "breakfast"
else: echo "day"
```

`if` can also give a value: `let word = if n == 1: "cup" else: "cups"`.

## Lists and tables

```nim run name=lists.nim
import std/[sequtils, algorithm, tables]

var cities = @["Kyoto", "Nara"]       # a list, its type is seq[string]
cities.add "Osaka"
echo cities, " ", cities.len, " ", cities[0], " ", "Nara" in cities

for i, city in cities: echo i, ": ", city

let numbers = @[5, 3, 8]
echo numbers.sorted, " ", numbers.max, " ", numbers.mapIt(it * 2), " ", numbers.filterIt(it > 3)

var people = {"Kyoto": 1_440_000, "Nara": 350_000}.toTable
people["Osaka"] = 2_750_000
echo people["Osaka"], " ", people.getOrDefault("Tokyo", 0)
```

In `mapIt` and `filterIt`, the word `it` stands for each item.

## Procs

```nim run name=procs.nim
proc area(width, height: float): float =
  width * height                      # the last value is the result

proc greet(name: string, greeting = "Hello") =
  echo greeting, ", ", name

echo area(3, 4)
greet "Ada"                           # brackets are optional here
greet("Alan", greeting = "Hi")
echo 2.5.area(2)                      # the same as area(2.5, 2)
```

The last line shows a rule that is used everywhere: `a.f(b)` means `f(a, b)`. So your own procs look like methods.

In a longer proc you can fill `result`, which exists from the start:

```nim run name=result.nim
proc evens(limit: int): seq[int] =
  for i in 1 .. limit:
    if i mod 2 == 0: result.add i

echo evens(10)
```

## Your own types

```nim run name=types.nim
type
  Color = enum red, green, blue
  Point = object
    x, y: int
    color: Color

proc `$`(p: Point): string = "(" & $p.x & ", " & $p.y & ")"

var p = Point(x: 1, y: 2, color: green)
p.x = 10
echo p, " ", p.color
```

An `object` is a value: `var q = p` makes a copy, and changing `q` does not touch `p`. When several places should see the *same* thing, make it a `ref object`. Lists of things that a page can change, like the tasks of a to-do list, are usually `ref object`.

```nim run name=refs.nim
type Task = ref object
  text: string
  done: bool

let a = Task(text: "Water the plants")
let b = a                             # the same task, not a copy
b.done = true
echo a.done
```

## When something goes wrong

```nim run name=errors.nim
import std/strutils

proc read(s: string): int =
  try: parseInt(s)
  except ValueError:
    echo "\"", s, "\" is not a number"
    0

echo read("42") + read("tea")
```

## Coming from Python

| Python | Nim |
|---|---|
| `x = 5` | `var x = 5`, later `x = 6` |
| `print("a", b)` | `echo "a", b` |
| `def f(a: int) -> int:` | `proc f(a: int): int =` |
| `f"{x:.2f}"` | `fmt"{x:.2f}"` with `import std/strformat` |
| `[1, 2, 3]`, `len(xs)`, `xs.append(4)` | `@[1, 2, 3]`, `xs.len`, `xs.add 4` |
| `[x * 2 for x in xs if x > 1]` | `xs.filterIt(it > 1).mapIt(it * 2)` with `std/sequtils` |
| `{"a": 1}` | `{"a": 1}.toTable` with `std/tables` |
| `range(10)`, `range(1, 11)` | `0 ..< 10`, `1 .. 10` |
| `None`, `is None` | `nil`, `isNil`, or an `Option` from `std/options` |
| `str(x)`, `int("5")` | `$x`, `parseInt("5")` |
| `class Dog:` | `type Dog = ref object`, and procs that take a `Dog` |
| `and`, `or`, `not`, `in` | the same |
| `//`, `%`, `**` | `div`, `mod`, `^` with `std/math` |
| `lambda x: x + 1` | `proc (x: int): int = x + 1` |
| `with open(f) as h: s = h.read()` | `let s = readFile(f)` |

Names are friendly in one more way: Nim does not care about underscores and capital letters after the first letter, so `onClick` and `on_click` are the same name. Use the style you like.

## Learn more

The [Nim manual](https://nim-lang.org/docs/manual.html) and the [standard library](https://nim-lang.org/docs/lib.html) are complete and searchable. Almost everything there works in a page; [Modules](modules.md) lists what does.
