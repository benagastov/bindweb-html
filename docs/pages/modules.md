---
title: Modules and packages
menu: Modules
summary: Split your code into files, use Nim's standard library, and add packages.
---
## Your own files

Put the code into `main.nim` next to the page and name it in the script tag:

```html
<script type="nim" src="main.nim"></script>
```

From there on it is normal Nim. `import helpers` looks for `helpers.nim` in the same folder, `import parts/card` for `parts/card.nim`.

```nim
# helpers.nim
import std/strformat

proc money*(cents: int): string =      # the * makes it visible outside
  fmt"{cents div 100}.{cents mod 100:02} euro"
```

```nim
# main.nim
import bindweb, helpers

display money(1995)
```

This needs a web server, because browsers do not let a page from the disk read other files. `bindweb serve` is one. A [finished page](publish.md) does not need it.

## The standard library

These modules work in a page:

<!-- modules -->

Write them with `std/` in front: `import std/strutils`, or several at once: `import std/[strutils, tables, json]`. Their documentation is on [nim-lang.org](https://nim-lang.org/docs/lib.html).

A few notes:

- **times** knows the visitor's time zone. `now()` is their time.
- **random** works, call `randomize()` first.
- **json** works. For data from servers, `fetch(url).json(MyType)` is shorter.
- **os** and files work on the program's own [files in memory](data.md).
- **asyncdispatch**, **httpclient** and **net** cannot work, a page has no sockets. Use [`fetch` and `await`](servers.md) from BindWeb instead. The error box says so when you try.

## Packages

Add a package from GitHub in the [settings](settings.md):

```html run network name=package.html
<p id="out"></p>
<script type="nim-config">
  packages = ["treeform/chroma@0.2.7"]
</script>
<script type="nim">
  import bindweb, chroma
  let green = parseHtmlColor("#0b6e5a")
  page["#out"].text = "Lighter: " & green.lighten(0.3).toHtmlHex
</script>
```

[Nim packages](https://nimble.directory) that are pure Nim usually work. Those that need C libraries, threads or sockets do not.

## Several scripts on a page

All `<script type="nim">` of a page are one program, in the order of the page. What the first one defines, the second one can use:

```html run name=two-scripts.html
<script type="nim">
  import bindweb
  proc twice(x: int): int = 2 * x
</script>

<p>Some text between them.</p>

<script type="nim">
  display twice(21)
</script>
```

To keep programs apart, give them different `env` attributes: `<script type="nim" env="demo">`. The live parts of the page belong to the first program.
