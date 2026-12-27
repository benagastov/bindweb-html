---
title: First steps
summary: Three ways to begin: right here, with one file, or with a folder for a real project.
---
## Try it right here

This is an editor. The program in it draws a button on this page. Press **Run**.

```nim run name=first.nim
import bindweb

let button = html.button("Click me")
display button

var clicks = 0
button.onClick:
  clicks += 1
  button.text = "Clicked " & $clicks & " times"
```

The first time, your browser gets the Nim compiler: about 2 MB, once. After that a change takes a fraction of a second.

For more room there is the [playground](playground.html). It keeps your page in this browser, makes a link for other people, and lets you download the result.

## Make a page

You need a text editor and one file, `index.html`:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Dice</title>
  <script src="https://cdn.jsdelivr.net/npm/bindweb@0.1"></script>
</head>
<body>
  <main nim-app>
    <h1>{{ number }}</h1>
    <button nim-click="roll">Roll</button>
  </main>

  <script type="nim">
    import std/random
    randomize()
    var number = rand(1 .. 6)

    proc roll() =
      number = rand(1 .. 6)
  </script>
</body>
</html>
```

Open `index.html` with a double-click. That is all: there is no project to set up and no server to start. The line with `script src` gets BindWeb from the internet. You can paste the same page into [CodePen, JSFiddle or another playground](playgrounds.md).

To work without the internet, [download BindWeb](bindweb.zip), put the folder `bindweb` next to your page, and write `src="bindweb/bindweb.js"` instead.

> When your page loads other files, for example Nim code from `main.nim`, it needs a small web server, because browsers do not let a page from the disk read its neighbours. The command line tool has one, see below. Python has one too: `python3 -m http.server`.

## A folder for a real project

With [Node](https://nodejs.org) 18 or newer you can use the command line tool. It is one file inside the `bindweb` folder of the [download](bindweb.zip).

```sh
node bindweb/cli.mjs new my-app       # makes a small to-do app
node bindweb/cli.mjs serve my-app     # shows it, reloads after every change
```

The new folder holds `index.html`, `main.nim`, `style.css` and its own copy of `bindweb`, so you can move it anywhere. [The command line tool](tool.md) lists everything it can do.

## What happens when the page opens

1. `bindweb.js` looks for `<script type="nim">` in the page and puts all of them together into one program.
2. If the browser has compiled exactly this program before, it starts at once.
3. If not, the browser loads the compiler and compiles the page. That takes a few seconds the first time and well below one second later.
4. The program runs. The parts with `nim-app` show their values, buttons work.

While you write a page this is all you need. For visitors you can [build a finished page](publish.md) that starts right away.

## Where the pieces go

| In the HTML | What it does |
|---|---|
| `<script type="nim">` | Nim code. Several scripts on a page share their variables. |
| `<script type="nim" src="main.nim">` | Nim code from a file. |
| `<main nim-app>` | A part of the page that shows live values: `{{ count }}`. |
| `nim-click="count += 1"` | Nim code that runs on a click, anywhere on the page. |
| `<script type="nim-config">` | [Settings](settings.md): files, packages, JavaScript modules. |

Next: build something with the [tutorial](tutorial.md).
