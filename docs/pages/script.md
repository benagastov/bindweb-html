---
title: Scripts and the JavaScript side
menu: Scripts and `bindweb.js`
summary: The attributes of the script tags, the events of a starting page, and what `window.bindweb` offers to JavaScript.
---
## The loader

`<script src="https://cdn.jsdelivr.net/npm/bindweb@0.1"></script>`, or `<script src="bindweb/bindweb.js"></script>` with your own copy, starts everything. It may stand in the head or at the end of the page, with `defer` or without. It finds the compiler by itself: next to it, in the folder `toolchain`.

## `<script type="nim">`

| Attribute | |
|---|---|
| `src="main.nim"` | code from a file |
| `target="out"` | where `display` and `ui:` show things: an id or a selector |
| `terminal` | `echo` writes into a terminal on the page |
| `config="page.toml"` | settings for the program of this script, from a file or as JSON |
| `env="name"` | scripts with the same name belong together; others are programs of their own |

`text/nim` works as a type too.

## `<script type="nim-config">`

[Settings](settings.md) for all programs of the page, as TOML or JSON, also with `src`.

## `<script type="nim-editor">` and `<bindweb-editor>`

See [the editor](editor.md).

## While a page starts

The element `<html>` gets `data-bindweb="ready"` when all programs run, or `data-bindweb="error"`. You can use that in CSS:

```css
html:not([data-bindweb="ready"]) .needs-nim { opacity: .4; }
```

Events on `document`:

| | |
|---|---|
| `bindweb:progress` | `detail.stage` is `download`, `start`, `compile` or `done`; while loading there are `loaded` and `total` |
| `bindweb:ready` | everything has started, or tried to: `detail.ok` |
| `bindweb:error` | `detail.title`, `hint`, `place`, `details` |

## `window.bindweb`

**`bindweb.ready`** is a promise that is done when the page has started. **`bindweb.version`** is the version.

**`bindweb.run(code, options)`** compiles and runs Nim code and gives back a program:

| Option | |
|---|---|
| `target` | an element, an id or a selector for `display` |
| `terminal` | `true`, or a `<bindweb-terminal>` element, for `echo` |
| `errors` | an element for the error box |
| `config` | settings, as an object |
| `name` | a name for messages |

`program.ok` tells whether it started, `program.report` what went wrong, and `program.stop()` ends it with all handlers, timers and views.

**`bindweb.compile(code, options)`** only compiles and gives back `{ ok, wasm, report }`. Good for checking code: `report` says what is wrong, with `title`, `hint` and `place`. Options: `name` and `config`.

**`bindweb.build(html, options)`** turns a page, given as text, into one that needs no compiler. The answer has `html`, and `remote`, a list of addresses that the page still loads from elsewhere. A mistake in the code makes the promise fail, with the explanation in `error.report`.

**`bindweb.clearCache()`** forgets all compiled programs in this browser.
