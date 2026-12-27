---
title: JavaScript from Nim, and Nim from JavaScript
menu: JavaScript
summary: Everything a browser offers has a JavaScript name. In Nim you write the same name.
---
```nim run name=js.nim
import bindweb

echo window.navigator.language
echo window.Math.max(3, 9, 4)
console.log("This goes to the browser's console", 42)

let today = window.Date.new()
echo today.toLocaleDateString("en-GB", (weekday: "long", month: "long", day: "numeric"))
```

`window` is the start of everything. `document` and `console` are there as well.

| In JavaScript | In Nim |
|---|---|
| `navigator.language` | `window.navigator.language` |
| `el.scrollTop = 0` | `el.scrollTop = 0` |
| `list[0]`, `obj["my-key"]` | the same |
| `new Date(2026, 0, 1)` | `window.Date.new(2026, 0, 1)` |
| `f(1, 2)`, when `f` is a value | the same |
| `{ width: 100, label: "x" }` | `(width: 100, label: "x")`, a tuple |
| `[1, 2, 3]` | `@[1, 2, 3]` |
| `x => x * 2` | `proc (x: float): float = x * 2` |
| `await promise` | `await promise` |

The compiler does not check names after a dot here. They are looked up when the program runs, like in JavaScript. A mistake becomes a `JsError`, which you can catch.

## Two buttons

One calls a JavaScript function, the other a Nim proc:

```html run name=buttons.html
<script>
  function changeColour(button) { button.style.background = "gold"; }
</script>

<script type="nim">
  import bindweb

  var clicks = 0
  let status = html.p("Click one of them.")

  proc greet(name: string) =
    clicks += 1
    status.text = "Hello " & name & "! Click " & $clicks

  let gold = html.button("Call JavaScript")
  gold.onClick: window.changeColour(gold)

  display gold
  display html.button("Call Nim", on_click = greet("Ada"))
  display status
</script>
```

A function from an ordinary `<script>` belongs to `window`. Its answer is a value that Nim can use: `let sum = window.add(2, 3).to(int)`.

## Values

What comes from JavaScript is a `JsValue`. Turn it into a Nim value before you calculate with it:

```nim run name=values.nim
import bindweb

let data = window.JSON.parse("""{"name": "Kyoto", "people": 1440000, "tags": ["old", "big"]}""")

let people = data.people.to(int)
echo people * 2, " ", data.name.to(string).len, " ", data.tags.to(seq[string])

type City = object
  name: string
  people: int
echo data.to(City)

for key, value in data: echo key, " = ", value
echo "area" in data, " ", data.area.isUndefined
```

The other way needs no help. Numbers, texts, lists, tuples, objects, tables, options and procs turn into JavaScript values by themselves, as arguments and when you set something.

## Procs as callbacks

```nim run name=callbacks.nim
import bindweb

let numbers = toJs(@[3, 1, 2])
let doubled = numbers.map(proc (x: int): int = x * 2)
echo doubled

let later = proc () = echo "a moment later"
discard window.setTimeout(later, 100)
```

BindWeb looks at the proc and hands it exactly the arguments it asks for, in their types.

## Drawing, sound, camera ...

The [examples](examples.html) use the canvas, the sound system and the camera this way. A canvas for a start:

```nim run name=canvas.nim
import bindweb

let canvas = html.canvas(width = 300, height = 120)
display canvas
let pen = canvas.js.getContext("2d")

for i in 0 ..< 12:
  pen.fillStyle = "hsl(" & $(i * 30) & " 70% 50%)"
  pen.fillRect(i * 25, 20 + i * 6, 22, 60)
```

Calls to JavaScript cost a little. For pictures with thousands of points, fill a string with bytes and hand it over once: `Bytes(pixels)` arrives as a `Uint8Array`. The [Mandelbrot example](examples/mandelbrot.html) does that.

## Libraries

Name the modules you need in the [settings](settings.md). They are loaded before your program starts:

```html run network name=library.html
<button id="go">Party</button>

<script type="nim-config">
  [js_modules]
  "https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/+esm" = "confetti"
</script>
<script type="nim">
  import bindweb
  let confetti = jsModule("confetti")

  onClick "#go":
    confetti((particleCount: 120, spread: 70, origin: (y: 1.0)))
</script>
```

A module can offer several names and a default. Call it directly for the default, as above, or write a name: `lib.create(...)`.

Your own modules work the same way: `"./chart.js" = "chart"`. To load one only when it is needed: `let lib = await jsImport("https://...")`. Libraries that come with a normal `<script src="...">` are simply there: `window.Chart`.

For a short piece of JavaScript there is `jsEval`:

```nim
let twice = jsEval("(x) => x * 2")
echo twice(21)
```

## Nim from JavaScript

Give JavaScript a proc by putting it into `window`:

```html run name=from-js.html
<button onclick="document.getElementById('sum').textContent = add(2, 3)">Ask Nim</button>
<b id="sum"></b>

<script type="nim">
  import bindweb
  window.add = proc (a, b: int): int = a + b
</script>
```

`bindweb.js` itself can be used from JavaScript too:

```js
await bindweb.ready;                                  // the page's scripts have started
const program = await bindweb.run('echo 1 + 1', {     // compile and run some Nim
  target: 'out',                                      // where display() shows things
  terminal: true,                                     // give echo a terminal there
});
program.stop();                                       // end it: handlers, timers, views
const { html } = await bindweb.build(pageAsText);     // one finished page, no compiler needed
```

The page tells what happens with events on `document`: `bindweb:progress`, `bindweb:ready` and `bindweb:error`. More under [Scripts and the JavaScript side](script.md).
