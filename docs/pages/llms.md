# BindWeb for HTML

> Write web apps in Nim inside an HTML page. A script tag loads the compiler, which runs in the browser. No installation, no build step, no server. Optional: build a finished page that needs no compiler.

## Rules for writing a BindWeb page

- Load BindWeb with `<script src="https://cdn.jsdelivr.net/npm/bindweb@0.1"></script>` (or an own copy, `bindweb/bindweb.js`), then put Nim 2 code in `<script type="nim">`. Write `import bindweb` for everything that touches the page. This is Nim, not Python or JavaScript.
- For anything that changes, prefer live HTML: an element with `nim-app`, and inside it `{{ expression }}`, `nim-if`, `nim-elif`, `nim-else`, `nim-for="i, x in xs"`, `nim-model="variable"`, `nim-click="code"`, `nim-class="name: condition"`, `nim-disabled="condition"`. Changing a variable is enough, never update such a part by hand.
- Variables used in the HTML are top-level `var`s of the script. Items of a list that are edited in place must be `ref object`.
- In an attribute with double quotes, a Nim string needs `&quot;` or single quotes around the attribute. Better: call a proc.
- The same as Nim code: `ui "#app":` with tags as calls (`h2 "Hi ", name`, `button("+", on_click = n += 1)`, `input(model = name)`).
- Elements: `page["#id"].text = "x"`, `page.find("li")`, `html.p("text", class = "a")`, `el.add child`.
- Events: `onClick "#id": code`, `onKey "Enter", "#id": code`, `whenever "input", "#id": code`; `event` and `this` exist inside. Timers: `every 1: code`, `after 3: code`, `eachFrame: code` with `dt`.
- Waiting: `await` works in event blocks and in procs marked `{.async.}`; at top level use `async:`. `await sleep(0.5)`. No asyncdispatch, no httpclient, no threads.
- Servers: `await fetch(url).json(MyType)`, `await fetch(url, body = value)`.
- Data: `remember variable` keeps it for the next visit. `storage["k"] = "v"`. `await openFile(".csv")`, `saveFile name, text`.
- JavaScript: `window.anything`, `window.Date.new()`, convert with `.to(int)`, `.to(string)`, `.to(MyType)`; objects are tuples `(width: 100)`; procs become callbacks by themselves.
- `int` has 32 bits. `$x` makes text. `fmt"{x:.2f}"` needs `import std/strformat`. `@[...]` is a list, `{...}.toTable` needs `import std/tables`.
- Check with `node bindweb/cli.mjs check page.html --json`. Build with `node bindweb/cli.mjs build page.html --single`.

## The smallest page

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Counter</title>
<script src="https://cdn.jsdelivr.net/npm/bindweb@0.1"></script>
<main nim-app>
  <h1>{{ count }}</h1>
  <button nim-click="count += 1">+</button>
</main>
<script type="nim">
  var count = 0
</script>
</html>
```
