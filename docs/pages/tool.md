---
title: The command line tool
menu: Command line
summary: `new`, `serve`, `check` and `build`, in one file that needs only Node.
---
`cli.mjs` is part of the `bindweb` folder. It needs [Node](https://nodejs.org) 18 or newer, and neither Nim nor a C compiler.

```sh
node bindweb/cli.mjs help
```

To save typing, make a short name for it: `alias bindweb="node ~/bindweb/cli.mjs"`.

## new

```sh
bindweb new my-app
```

Makes a folder with a small to-do app: `index.html`, `main.nim`, `style.css`, and a copy of what a page needs of BindWeb.

## serve

```sh
bindweb serve my-app
bindweb serve my-app --port 9000 --host 0.0.0.0
```

A web server for your own computer. Pages reload when you save a file. With `--host 0.0.0.0`, phones and tablets in the same network can open the page too; the tool prints the address.

## check

```sh
bindweb check                # every page in this folder
bindweb check index.html
bindweb check helpers.nim
bindweb check my-app --json
```

Compiles without writing anything and explains mistakes. The exit code is 1 when there are any, so it fits into scripts. With `--json` the answer is data:

```json
{
  "ok": false,
  "checked": 1,
  "problems": [
    { "file": "index.html", "line": 14, "column": 6,
      "title": "Nim does not know the name `cuont`.", "hint": "Did you mean `count`?" }
  ]
}
```

## build

```sh
bindweb build my-app               # to the folder build
bindweb build my-app -o public
bindweb build index.html --single  # one HTML file with everything inside
```

| | |
|---|---|
| `-o`, `--out` | the folder for the result |
| `--single` | one file per page |
| `--debug` | keeps line numbers for error messages |
| `--wasm-opt` | makes programs smaller with Binaryen's `wasm-opt`, if you have it |

A folder is taken over whole: pages with Nim are built, everything else is copied, Nim source files stay behind. More in [Finished pages](publish.md).
