---
title: Events and timers
menu: Events and timers
summary: Run code when someone clicks, types or presses a key, and when time passes.
---
```html run name=events.html
<button id="hello">Say hello</button>
<input id="word" placeholder="Type here">
<p id="out"></p>

<script type="nim">
  import bindweb

  onClick "#hello":
    page["#out"].text = "Hello!"

  onInput "#word":
    page["#out"].text = this.value & " has " & $this.value.len & " letters"
</script>
```

Inside the block, `this` is the element you asked for, and `event` is what happened.

## Three ways to write it

```nim
onClick "#save":                      # a block
  save()

onClick("#save", save)                # a proc that exists

proc save() {.onClick: "#save".} =    # a proc that says it itself
  echo "saved"
```

A proc used as a handler takes nothing, or the event, or the event and the element: `proc save(event: Event; this: Element)`.

In HTML you can write the code into the element. This works anywhere on the page:

```html run name=nim-click.html
<button nim-click="greet()">Greet</button>
<input nim-keydown.enter="greet()" placeholder="or press Enter">

<script type="nim">
  import bindweb
  var times = 0
  proc greet() =
    times += 1
    display "Hello number ", times
</script>
```

## Which events

| | |
|---|---|
| `onClick "#a":` | a click, a tap, or Enter on a button |
| `onInput "#a":` | every change while someone types |
| `onChange "#a":` | a finished change: a choice, a tick, a field that is left |
| `onSubmit "#form":` | a form is sent. The page does not reload. |
| `onKey "Enter", "#a":` | a key, in this element |
| `onKey "ctrl+s":` | a key, anywhere. On a Mac the Command key counts as ctrl. |
| `whenever "dblclick", "#a":` | any event the browser has, by [its name](https://developer.mozilla.org/docs/Web/Events) |
| `whenever "resize", window:` | events of the window |

`onClick` without a selector means the whole page. A selector also covers elements that come later: a handler for `".row button"` works for rows that you add tomorrow.

## What happened

| | |
|---|---|
| `event.value` | what is now in the input |
| `event.key` | the key: `"a"`, `"Enter"`, `"ArrowLeft"` |
| `event.x`, `event.y` | where, in the window |
| `event.offsetX`, `event.offsetY` | where, inside the element |
| `event.shift`, `.ctrl`, `.alt`, `.meta` | keys held down |
| `event.target` | the innermost element, for example a picture inside your button |
| `event.preventDefault()` | do not do what the browser would do |
| `event.stopPropagation()` | do not tell the elements around |
| `event.js` | everything else: `event.js.pressure` |

## Options

```nim
onClick "#start", once = true: begin()           # only the first time
onInput "#search", wait = 0.3: search(this.value) # when typing stops for 0.3 seconds
let l = onClick("#a", count)                     # keep it ...
l.stop()                                         # ... to end it
```

## A handler for each item of a loop

Every turn of a loop has its own variables, so this does what it looks like:

```nim run name=loop-buttons.nim
import bindweb

for color in ["tomato", "gold", "skyblue"]:
  let button = html.button(color)
  display button
  button.onClick:
    button.style.background = color
```

## Time

```nim run name=timers.nim
import bindweb

let clock = html.b()
display "Seconds: ", clock

var seconds = 0
let ticking = every(1):
  seconds += 1
  clock.text = seconds

after 5:
  ticking.stop()
  display "That is enough."
```

- `every 0.5:` again and again, `after 3:` once.
- `eachFrame:` runs each time the screen is drawn, about 60 times a second. `dt` is the time since the last one: `x += speed * dt`.
- Inside code that waits there is also `await sleep(0.5)`, see [Waiting](waiting.md).

## Events of your own

Parts of a page that do not know each other can talk with events:

```nim run name=own-events.nim
import bindweb

whenever "saved":
  display "Saved: ", event.detail.name.to(string), ", ", event.detail.size.to(int), " bytes"

emit "saved", (name: "notes.txt", size: 420)
```

JavaScript on the same page receives them as well: `document.addEventListener("saved", ...)`.
