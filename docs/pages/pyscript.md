---
title: Coming from PyScript
summary: The idea is the same: a language you like, in a script tag. This page puts both side by side.
---
| | PyScript | BindWeb |
|---|---|---|
| Language | Python | Nim |
| In the page | an interpreter (Pyodide or MicroPython) | a compiler. Its result runs alone. |
| First visit | several MB, with Pyodide more than 10 | about 2.1 MB |
| A finished page | needs the interpreter | 35 to 75 KB for the examples here |
| Speed of calculations | that of Python, NumPy is fast | that of compiled code |
| Mistakes in names and types | found when the line runs | found before the page starts |
| Libraries | much of the Python world, NumPy, pandas | Nim's standard library, pure Nim packages, all of JavaScript |
| Code in workers | yes | not yet |

If you need NumPy, pandas or Matplotlib, PyScript is the right tool. If you want an app that starts quickly and stays small, try Nim.

## The same things, written

| PyScript | BindWeb |
|---|---|
| `<script type="py">` | `<script type="nim">` |
| `<script type="py" src="main.py">` | `<script type="nim" src="main.nim">` |
| `<script type="py" terminal>` | `<script type="nim" terminal>` |
| `<script type="py-editor">` | `<script type="nim-editor">` |
| `<py-config>` | `<script type="nim-config">` |
| `from pyscript import web, when` | `import bindweb` |
| `web.page["#out"].textContent = "hi"` | `page["#out"].text = "hi"` |
| `web.page.find(".item")` | `page.find(".item")` |
| `web.div("text", id="a")` | `html.div("text", id = "a")` |
| `page.append(x)` | `page.append x` |
| `el.classes.add("big")` | `el.classes.add "big"` |
| `el.style["color"] = "red"` | `el.style["color"] = "red"` |
| `@when("click", "#go")` over `def go(event):` | `onClick "#go":` and the code |
| `<button py-click="go">` | `<button nim-click="go">` |
| `display(x, target="out")` | `display x, target = "#out"` |
| `await fetch(url).json()` | `await fetch(url).json(MyType)` |
| `await asyncio.sleep(1)` | `await sleep(1)` |
| `from pyscript import window` | `window` is there |
| `window.Date.new()` | the same |
| `from pyscript.js_modules import x` | `jsModule("x")` |
| `ffi.create_proxy(f)` | not needed |
| `ffi.to_js({"a": 1})` | `(a: 1)` |
| `store = await storage("name")` | `remember variable`, or `storage` |
| `packages = ["numpy"]` | `packages = ["user/repo@version"]` |

## What PyScript has no word for

- Live views: `{{ count }}`, `nim-if`, `nim-for`, `nim-model` in HTML, and `ui:` in Nim. You change variables, the page follows.
- `bindweb build` makes a page that needs no compiler and no BindWeb folder.
- `remember todos` keeps a variable for the next visit.

For the language itself, [Nim in ten minutes](nim.md) has a table for people who know Python.
