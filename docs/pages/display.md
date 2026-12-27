---
title: Showing and asking
menu: Showing values
summary: `display` puts any value on the page, `echo` prints it, and `ask` asks the visitor.
---
## display

`display` shows a value in the form that suits it best:

```nim run name=display.nim
import bindweb
import std/tables

display "A text and a number: ", 42
display @[1, 2, 3]
display {"Kyoto": 1_440_000, "Nara": 350_000}.toTable
display @[(name: "Ada", born: 1815), (name: "Alan", born: 1912)]
display html.button("A real button", on_click = echo "pressed")
display Html("<mark>HTML code</mark>")
```

Lists of objects and tuples become tables. Elements are shown as they are.

The output appears where the script is on the page. To put it somewhere else, name a place: `display x, target = "#result"`. To replace what is there: `append = false`. A whole script can have a place too:

```html
<div id="result"></div>
<script type="nim" target="result">
  import bindweb
  display "inside the div"
</script>
```

## Your own types

Give your type a proc `toHtml`, and `display` uses it:

```nim run name=tohtml.nim
import bindweb

type Stars = distinct int

proc toHtml(s: Stars): Element =
  html.span(style = {"color": "orange", "font-size": "1.6rem"}):
    for i in 1 .. 5: (if i <= int(s): "★" else: "☆")

display Stars(4)
```

## echo and the terminal

`echo` writes to the browser's console, where only you see it. Add the word `terminal` to the script, and the page gets a terminal instead:

```html run name=terminal.html
<script type="nim" terminal>
  import std/[terminal, strutils]

  echo "Hello from a program."
  for i in 1 .. 5: echo "*".repeat(i)
  styledEcho fgGreen, styleBright, "Colours", resetStyle, " work as well."
</script>
```

## Asking

`await ask("...")` reads a line in the terminal. The page stays alive meanwhile.

```nim run name=ask.nim
import bindweb
import std/strutils

async:
  let name = await ask("What is your name? ")
  echo "Hello ", name, "!"
  let year = await ask("When were you born? ")
  try: echo "You turn ", 2027 - parseInt(year), " in 2027."
  except ValueError: echo "That is not a year."
```

Nim's own `readLine(stdin)` works too. It opens the browser's small question window, and everything stops until the visitor answers.
