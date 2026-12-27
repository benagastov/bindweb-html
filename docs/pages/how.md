---
title: How it works
summary: What happens between a Nim script in a page and a program that runs, and why it is quick enough to use.
---
## The short version

```txt
<script type="nim">
   ↓  Nim compiler
C code
   ↓  C compiler
WebAssembly, which runs in your page
```

All of this happens in your browser. Nim normally turns programs into C and leaves the rest to a C compiler. BindWeb does the same, only that both compilers are WebAssembly programs themselves and run in the page, in a thread of their own.

PyScript brings an *interpreter* for Python into the browser, which has to be there every time a page opens. BindWeb brings a *compiler*. Its result is a small program that runs without it.

## Why it does not take long

A Nim compiler starts by reading and checking its own standard library, which takes most of the time of a small program. BindWeb does this once per visit and then takes a copy of the compiler's whole memory. For every later compile it puts that copy back and only looks at *your* code.

| Roughly, on a computer of today | |
|---|---|
| getting the compiler, once | 2.1 MB |
| first compile | 2 to 4 seconds |
| after a change | 0.1 to 0.5 seconds |
| the same page again | no compiling at all |

Compiled programs are kept in the browser (IndexedDB), under a fingerprint of the code, the settings and the version of BindWeb. That is why the compiler is not even loaded when nothing changed.

## One program per page

All scripts of a page are put together in one Nim program, in order. Then BindWeb adds the code from your HTML: every `nim-click` becomes a small proc, every `nim-app` a proc that draws it. So the compiler checks the names and types in your HTML just like the rest, and a mistake in `{{ totla }}` is found before the page starts.

## Talking to JavaScript

A program in WebAssembly cannot touch the page directly. It can only call functions that it was given, with numbers. BindWeb gives it about fifteen: get a property, set one, call a function, and so on.

JavaScript objects stay in a table on the JavaScript side. Nim holds their numbers, and counts how often. When the last Nim variable that holds an object is gone, the table lets go of it too. You see none of this: `window.document.title` looks like an ordinary value.

## Live views

A live view is a proc that describes what the page should look like. After every turn (a click, a timer, an answer from a server) BindWeb runs it again, compares the new description with the page and changes what differs. Elements stay the same elements, so the cursor, the focus and half-typed text survive.

There is no hidden bookkeeping about which variable belongs to which part of the page. That keeps the rules simple: change any variable in any way, the view follows. Drawing again costs well below a millisecond for normal pages. For a list with many thousands of rows, show only a part of it.

## A small change to Nim

In plain Nim, closures made in a loop share the loop's variables. In a page that would mean that ten buttons made in a loop all do what the last one does. BindWeb's edition of the compiler gives every turn of a loop its own variables when the body makes closures, as modern JavaScript does.

## Memory

Nim frees memory by itself, by counting references (`--mm:orc`), without pauses. A program starts with about 1 MB and grows when it needs more.

## What it is made of

- [Nim](https://nim-lang.org) 2.0.14, compiled to WebAssembly
- `wcc` from the project [xcc](https://github.com/tyfkda/xcc), a small C compiler that makes WebAssembly
- the C library [wasi-libc](https://github.com/WebAssembly/wasi-libc), without what a page never needs
- BindWeb's own library and runtime

Everything is free software. The licences are in the folder `licenses` of the download.
