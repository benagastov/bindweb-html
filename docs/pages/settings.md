---
title: Settings of a page
menu: Settings
summary: Files, packages, JavaScript modules and compiler options, in a `nim-config` script.
---
```html
<script type="nim-config">
  packages = ["treeform/chroma@0.2.7"]
  define = ["demo"]

  [files]
  "data/cities.csv" = "cities.csv"

  [js_modules]
  "./shapes.js" = "shapes"
</script>
```

The format is TOML. JSON works as well: start with `{`. Settings can also be in a file, `<script type="nim-config" src="page.toml">`, and a single script can have its own: `<script type="nim" config="page.toml">`.

Most pages need no settings at all.

## All settings

| | |
|---|---|
| `files` | Files to load before the program starts: where from, and its name in the program. |
| `packages` | Nim packages from GitHub: `"user/repo"` or `"user/repo@version"`. |
| `js_modules` | JavaScript modules: the address, and the name for `jsModule("name")`. |
| `define` | Names for `when defined(name):`. `"speed=3"` gives a value. |
| `mode` | `"debug"`, the default, knows line numbers when something fails. `"release"` is faster and smaller. |
| `errors` | `"page"`, the default, shows mistakes in a box. `"console"` only writes them to the console. |
| `flags` | Other options for the Nim compiler, like `"--panics:on"`. |
| `stack` | Memory for procs that call each other very deeply, in bytes. The default is 1048576. |

A setting that BindWeb does not know is a mistake, and it says so. That finds typing errors early.

## files

The left side is an address, seen from the page. The right side is the name of the file inside the program:

```toml
[files]
"data/cities.csv" = "cities.csv"          # readFile("cities.csv")
"img/logo.png" = "pictures/"              # a folder: pictures/logo.png
"lib/shapes.nim" = "shapes.nim"           # Nim code: import shapes
```

Nim modules in the same folder as the script need no setting. `import helpers` finds `helpers.nim` by itself.

## packages

BindWeb takes packages from GitHub through the public network [jsDelivr](https://www.jsdelivr.com). A fixed version makes sure that the page still works next year. A package must be written in Nim only: one that needs a C library, threads or a network socket cannot run in a page.

## Together with the command line tool

`bindweb build` and `bindweb check` read the same settings. Files and packages then become part of the finished page.
