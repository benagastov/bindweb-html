---
title: Your first app: a tea timer
menu: Tutorial: a tea timer
summary: Six small steps from an empty page to an app with buttons, a countdown and a sound. Every step runs on this page.
---
You need no experience with Nim. Type along or change the examples, they are yours.

## 1. Show a number

A live part of a page is an element with `nim-app`. Inside it, `{{ }}` shows a value from the program.

```html run name=step1.html
<main nim-app>
  <h1>{{ left }}</h1>
</main>

<script type="nim">
  var left = 120
</script>
```

`var` makes a variable. This one holds the seconds that are left.

## 2. Make it look like a clock

120 should be 2:00. A **proc** is a piece of code with a name. It takes values in and gives one back.

```html run name=step2.html
<main nim-app>
  <h1>{{ clock(left) }}</h1>
</main>

<script type="nim">
  import std/strformat

  var left = 120

  proc clock(seconds: int): string =
    fmt"{seconds div 60}:{seconds mod 60:02}"
</script>
```

- `seconds: int` says what comes in, a whole number. `: string` says what comes out, a text.
- `div` divides without a rest, and `mod` gives the rest.
- `fmt"..."` is a text with values in it. `:02` fills up with a zero, so 5 becomes `05`.
- `import std/strformat` brings `fmt` from the standard library.

## 3. Let it run

`every 1:` runs its block once a second.

```html run name=step3.html
<main nim-app>
  <h1>{{ clock(left) }}</h1>
  <button nim-click="running = not running">{{ if running: "Pause" else: "Start" }}</button>
</main>

<script type="nim">
  import bindweb
  import std/strformat

  var left = 120
  var running = false

  proc clock(seconds: int): string =
    fmt"{seconds div 60}:{seconds mod 60:02}"

  every 1:
    if running and left > 0:
      left -= 1
</script>
```

Two things are new. `nim-click` holds the code for a click. And `import bindweb` brings everything for web pages: `every` comes from there.

Nothing tells the page to change. After every event and every tick BindWeb compares what the page should show with what it does show, and updates the difference.

## 4. Several kinds of tea

An **object** keeps values that belong together. `@[ ]` is a list, and `nim-for` repeats an element for each thing in it.

```html run name=step4.html
<main nim-app>
  <h1>{{ clock(left) }}</h1>
  <p>
    <button nim-for="t in teas" nim-click="start t">{{ t.name }}</button>
  </p>
  <p nim-if="left == 0">Your {{ tea.name }} is ready.</p>
</main>

<script type="nim">
  import bindweb
  import std/strformat

  type Tea = object
    name: string
    seconds: int

  let teas = @[
    Tea(name: "Green tea", seconds: 120),
    Tea(name: "Black tea", seconds: 240),
    Tea(name: "Quick test", seconds: 3)]

  var tea = teas[0]
  var left = tea.seconds
  var running = false

  proc clock(seconds: int): string =
    fmt"{seconds div 60}:{seconds mod 60:02}"

  proc start(t: Tea) =
    tea = t
    left = t.seconds
    running = true

  every 1:
    if running and left > 0:
      left -= 1
</script>
```

`let` is like `var`, but the value never changes. `nim-if` shows an element only when something is true.

## 5. Ring

The browser can make sounds, but only JavaScript has names for it. In Nim you use the same names, starting from `window`:

```nim run name=ring.nim
import bindweb

proc ring() =
  let audio = window.AudioContext.new()
  let tone = audio.createOscillator()
  tone.frequency.value = 660
  tone.connect(audio.destination)
  tone.start()
  tone.stop(audio.currentTime.to(float) + 0.4)

let button = html.button("Ring")
display button
button.onClick: ring()
```

`window.AudioContext.new()` is `new AudioContext()` in JavaScript. `.to(float)` turns a JavaScript value into a Nim number, so that Nim can count with it.

## 6. All together

The finished timer adds a progress bar, some style, and the time in the title of the browser tab. [Open it](examples/timer.html), or read it in the [playground](playground.html#example=timer).

You have seen the main ideas now:

- variables hold the state, the page shows it
- procs give names to actions
- `nim-click`, `nim-if` and `nim-for` connect the two
- `window` opens the door to everything a browser can do

## What next

- [Live views in HTML](live.md) has all the `nim-` attributes.
- [Nim in ten minutes](nim.md) shows more of the language.
- [Keeping data](data.md): with `remember teas` a list survives a reload.
