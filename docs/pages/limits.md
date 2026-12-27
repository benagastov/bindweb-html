---
title: What is different in a page
menu: Limits
summary: Where Nim in a page is not the same as Nim on a computer, and what to do about it.
---
## A page is not a computer

| Not there | Instead |
|---|---|
| Threads | `async` and `await` for waiting. Long calculations block the page, so give it a break with `await nextFrame()`. |
| Sockets, servers, `httpclient` | [`fetch` and `connect`](servers.md) |
| The visitor's files | [`openFile` and `saveFile`](data.md). Files in memory work as usual. |
| Other programs, `osproc` | nothing: a page may not start programs |
| C libraries, `{.compile.}`, `dynlib` | JavaScript libraries, see [JavaScript](javascript.md) |
| Assembler | nothing |

## Numbers

`int` has 32 bits in a page: whole numbers up to 2,147,483,647. Beyond that, Nim raises an `OverflowDefect` instead of counting wrong. Use `int64` for larger ones, and `float` for amounts that come from JavaScript.

## Endless loops

`while true:` without a way out freezes the tab, as it does in JavaScript. Close the tab. Your code in the playground is still there when you come back.

## Loops and closures

Every turn of a loop has its own variables, so handlers made in a loop each remember their own. In plain Nim they would share them. Loops that contain `yield` or `await` follow plain Nim. Copy the value first there: `let mine = item`, inside a proc of its own.

## Starting and ending

A script runs from top to bottom, once. Afterwards the program stays there and waits for events. Destructors of global variables do not run when the page closes.

## Speed

Programs in WebAssembly run at a good part of the speed of native ones, and much faster than interpreted Python: the [Mandelbrot example](examples/mandelbrot.html) colours 345,600 points with up to 80 steps each in well below a second. What costs time are calls from Nim to JavaScript. Do the calculation in Nim, and hand the result over in one piece.

For the last bit of speed, `nim js` or a native compiler may do better. BindWeb's C compiler is small and quick, but does not optimise as hard as the big ones.

## Size

A finished page sends 11 KB for the runtime plus your program, 20 to 60 KB for the examples here. That is small for an app, and a lot for a page that only makes a menu open. JavaScript is the better choice there.

## Privacy

Code, data and storage stay in the visitor's browser. BindWeb sends nothing anywhere and loads nothing from other servers unless your page asks for it.

But remember that everything in a page can be seen by its visitors, also in a finished one. Never put passwords or secret keys into it.
