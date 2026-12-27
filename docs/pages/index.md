---
title: Web apps in Nim, right in your HTML
menu: What BindWeb is
summary: Put a Nim program between two script tags and open the page. The compiler runs in the browser, so there is nothing to install and nothing to build.
---
<div class="go"><a href="start.html">First steps</a><a href="playground.html">Open the playground</a><a href="examples.html">Examples</a></div>

<div class="pair">

```html run auto side name=hello.html
<main nim-app>
  <h2>Hello {{ name }}!</h2>
  <input nim-model="name" aria-label="Your name">
  <button nim-click="cups += 1">Drink a cup of tea</button>
  <p nim-if="cups > 0">{{ name }} had {{ cups }} {{ if cups == 1: "cup" else: "cups" }}.</p>
</main>

<script type="nim">
  var name = "World"
  var cups = 0
</script>
```

</div>

This is the whole program, and it runs here. Change something and press **Run**.

## What you get

<div class="points">
<div><h3>A page is a program</h3><p>Write <code>{{ name }}</code> where a value belongs. When the value changes, the page follows.</p></div>
<div><h3>Real Nim</h3><p>Types, lists, tables, dates, JSON and more than 100 modules of the standard library, compiled to WebAssembly.</p></div>
<div><h3>The whole browser</h3><p>Everything JavaScript can use, Nim can use, with the same names: <code>window.navigator.clipboard</code>.</p></div>
<div><h3>Mistakes explained</h3><p>A box on the page shows the line and says in plain words what is wrong and what to try.</p></div>
<div><h3>Take it anywhere</h3><p>One line from a CDN, or one folder of your own. It works on any web server, in CodePen, without the internet, and from a USB stick.</p></div>
<div><h3>Finished pages are small</h3><p>One command turns your page into one that needs no compiler. The examples here then take 35 to 75 KB, all in.</p></div>
</div>

## A page of your own

Save this as a file and open it with a double-click:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>My page</title>
  <script src="https://cdn.jsdelivr.net/npm/bindweb@0.1"></script>
</head>
<body>
  <p id="out"></p>

  <script type="nim">
    import bindweb
    page["#out"].text = "Nim is here."
  </script>
</body>
</html>
```

The one line with `script src` is all there is to install. It also works in [CodePen, JSFiddle and other playgrounds](playgrounds.md), and there is a [folder to download](portable.md) for work without the internet.

Next, read [First steps](start.md), or build a small app in the [tutorial](tutorial.md). If you do not know Nim yet, [Nim in ten minutes](nim.md) shows enough to begin.
