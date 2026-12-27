---
title: Finding mistakes
summary: What the error box tells you, how to look inside a running program, and mistakes that happen to everyone.
---
Everybody makes them. Run this:

```nim run fails name=mistake.nim
import bindweb

let price = 180
let cups = 3
display "Together: ", prise * cups
```

The box says what is wrong, what to try, and where. **Full message** shows the compiler's own words, which help when you search the web.

## While the program runs

Some mistakes only show up when the code runs. The box then names the line and how the program got there:

```nim run fails name=runtime.nim
import bindweb

let teas = @["Green", "Black"]

proc third(): string =
  teas[2]

display third()
```

A handler that fails does not stop the rest of the page: the other buttons keep working.

## Looking inside

- `echo x` writes to the browser's console, or to the page's [terminal](display.md). To open the console: <kbd>F12</kbd>, or <kbd>Cmd</kbd> <kbd>Option</kbd> <kbd>I</kbd> on a Mac.
- `display x` shows lists and objects as tables.
- `echo x.repr` shows how a value is built inside, `echo typeof(x)` its type.
- `doAssert total > 0, "total must be positive"` stops with your message when something is not as you think.

## Mistakes that happen to everyone

| What you see | What it means |
|---|---|
| *Nim does not know the name `cuont`* | A typing mistake, or an `import` is missing. The box suggests both. |
| *... cannot be changed* | It was made with `let`, or it is a plain `object` in a loop. Use `var`, or a `ref object`. |
| *The result of ... is not used* | The proc gives something back. Use it, or write `discard` in front. |
| *type mismatch* | A text where a number is needed, or the other way round: `parseInt(s)`, `$n`. |
| *`{{ name }}` is only a text here* | `nim-app` is missing on an element around it. |
| *Nothing on the page matches "#titel"* | The id is different, or the element comes later. |
| *There is no entry 5 in the list* | Lists start at 0. The last entry is `list[^1]`. |
| *await only works in async code* | Put `{.async.}` on the proc, or write `async:` in front of the block. |

## Without a browser

The command line tool checks a page or a folder and prints the same explanations:

```sh
node bindweb/cli.mjs check index.html
node bindweb/cli.mjs check my-app --json     # for editors and AI agents
```

## When nothing happens at all

- Is the folder `bindweb` where the script tag looks for it? The console shows a 404 if not.
- Does the script tag say `type="nim"`?
- Did you open the page with a double-click, and it wants to load `main.nim`? Then use a [web server](start.md).
- Does the web site forbid it? A strict Content-Security-Policy has to allow `'wasm-unsafe-eval'`, and `worker-src blob:` for the compiler. [More](publish.md).

## Release mode

In the default mode, BindWeb adds what it needs to name lines, and that costs some speed. With `mode = "release"` in the [settings](settings.md) programs are smaller, and loops full of calculations run up to 2.5 times as fast. In exchange, a mistake while running no longer says where it was.
