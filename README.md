# BindWeb for HTML

Write web apps in [Nim](https://nim-lang.org) with one script tag. The compiler runs in the browser: nothing to install, no build step, no server.

```html
<script src="https://cdn.jsdelivr.net/npm/bindweb@0.1"></script>

<main nim-app>
  <h1>Hello {{ name }}!</h1>
  <input nim-model="name">
  <button nim-click="cups += 1">{{ cups }} cups of tea</button>
</main>

<script type="nim">
  var name = "World"
  var cups = 0
</script>
```

Save it as an HTML file and open it, or paste it into CodePen, JSFiddle or any other HTML playground.

**[Try it in the playground](https://benagastov.github.io/bindweb-html/playground.html)** · **[Documentation](https://benagastov.github.io/bindweb-html/)** · **[25 examples](https://benagastov.github.io/bindweb-html/examples.html)**

![The playground: Nim code on the left, the running page on the right](docs/media/playground.png)

## Buttons and functions

A button is one line of Nim, and a click calls a proc. It can be a Nim proc or a JavaScript function:

```html
<script src="https://cdn.jsdelivr.net/npm/bindweb@0.1"></script>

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

- `html.button("Text")` makes a button. Every other HTML element works the same way: `html.p`, `html.div`, `html.input`.
- `on_click = greet("Ada")` runs that call at every click.
- `window.changeColour(...)` calls JavaScript. Its answer comes back to Nim.
- `display` puts the element into the page.

If the button is already in your HTML, `nim-click` does it: `<button nim-click="greet(&quot;Ada&quot;)">`, inside a part with `nim-app`.

**[Run this example](https://benagastov.github.io/bindweb-html/playground.html#example=buttons)**. It comes from the first BindWeb, like [rotating squares](https://benagastov.github.io/bindweb-html/examples/rotate.html), [follow the pointer](https://benagastov.github.io/bindweb-html/examples/mouse.html) and [hashes](https://benagastov.github.io/bindweb-html/examples/hash.html).

## What it can do

- **Live HTML.** `{{ value }}`, `nim-if`, `nim-for`, `nim-model` and `nim-click` in the page. Change a variable, and the page follows.
- **Real Nim.** Types, JSON, dates, tables, `async` and more than 100 modules of the standard library.
- **The whole browser.** Everything JavaScript can use, with the same names: `window.navigator.clipboard`.
- **Mistakes explained.** The page shows the line and says in plain words what is wrong.
- **Finished pages.** One command, or a button in the playground, makes a page that needs no compiler. The examples then take 35 to 75 KB over the network.
- **An editor for your own site.** `<bindweb-editor>` lets readers change and run code.

## The compiler

The part that makes this portable is small: 2.1 MB for the whole tool chain. It is Nim 2.0.14 itself, compiled to WebAssembly, the C compiler `wcc`, a trimmed C library, and Nim's standard library. It is loaded once and takes 2 to 4 seconds to start. After that, a change compiles in 0.1 to 0.5 seconds. `toolchain-src/` shows how it is made.

## Use it

| | |
|---|---|
| From a CDN | `<script src="https://cdn.jsdelivr.net/npm/bindweb@0.1"></script>`, or `https://unpkg.com/bindweb@0.1` |
| Your own copy, also offline | copy `dist/` next to your page as `bindweb`, then `<script src="bindweb/bindweb.js"></script>` |
| One single file | `dist/bindweb.standalone.js` |
| Command line (Node 18) | `npx bindweb new my-app`, then `serve`, `check` or `build` |

It is tested in the engines of Chrome, Safari and Firefox. Compiling needs Chrome or Edge 124 or newer. Finished pages also run in older browsers.

## Work on it

```sh
npm install                      # esbuild and marked for the tools, Playwright for the tests
npm run build                    # dist/
npm run docs                     # docs/site/
npx playwright install chromium  # once
npm test                         # or: node tests/run.mjs live editor
```

You do not need Nim for this, except to change the compiler itself. [DESIGN.md](DESIGN.md) explains the decisions and the traps.

| | |
|---|---|
| `src/js` | the page loader, the bridge to JavaScript, live views, editor, page builder |
| `src/nim` | the library, `import bindweb` |
| `src/cli` | the command line tool |
| `toolchain`, `toolchain-src` | the compilers as they are used, and how they were made |
| `examples` | the pages of the gallery |
| `docs/pages` | the documentation; `docs/theme` holds its design and the playground |
| `tests` | tests in real browsers |

## And the BindWeb IDE?

[bindweb-nim-WASM-compiler](https://github.com/benagastov/bindweb-nim-WASM-compiler) is a complete IDE for Nim in the browser. This project shares its idea and its C compiler, and is made for the opposite end: a script tag in any page. The libraries differ, so programs are written differently.

## Licence

MIT. What is included from others is listed in [licenses/](licenses/README.md).
