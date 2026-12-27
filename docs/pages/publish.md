---
title: Finished pages
menu: Finished pages
summary: One command turns your page into one that needs no compiler. It starts right away and works on any web server.
---
```sh
node bindweb/cli.mjs build my-app
```

makes a folder `build`:

```txt
build/
  index.html             your page
  index.4xk2p9ab.wasm    your program
  bindweb-app.js         runs it (26 KB, or 11 KB compressed)
  style.css ...          everything else from your folder
```

Copy the folder to any web server. Nothing in it has to run there: no Node, no Nim, no special settings.

## One single file

```sh
node bindweb/cli.mjs build my-app --single
```

puts everything into one HTML file: the program, styles, pictures. You can open it with a double-click, send it by mail, or keep it on a USB stick. The to-do list from the examples is 65 KB this way.

The [playground](playground.html) can do this too, with the button **Download finished page**. So you can make finished pages without installing anything.

## What visitors get

| | Page with compiler | Finished page |
|---|---|---|
| First visit | about 2.1 MB, then a few seconds of compiling | 35 to 75 KB for the examples here |
| Later visits | starts at once | starts at once |
| Someone can read the Nim code | yes | no |
| You can change the page | with any text editor | build it again |

Both are fine for the web. For lessons, tools for yourself and quick ideas, keep the compiler. For visitors, build.

The programs of the examples have 70 to 220 KB, and about a third of that when your web server compresses them, as most do. [Binaryen](https://github.com/WebAssembly/binaryen) can make it 40% smaller: if you have it, add `--wasm-opt`.

## Where to put it

Any place for static files works: your own server, GitHub Pages, GitLab Pages, Cloudflare Pages, Netlify, Firebase Hosting, or a folder of your university's web space. For most of them you upload the folder `build` or name it as the *publish directory*.

## Strict web sites

A finished page needs no `eval` and no scripts inside the HTML. This Content-Security-Policy is enough:

```txt
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'
```

Pages that compile in the browser also need `worker-src blob:`.

## Search engines and first sight

The parts of your page outside `nim-app` are normal HTML, visible at once. Of the live parts, the builder keeps everything that does not depend on the program: headings, labels, empty forms. So a page does not start blank.
