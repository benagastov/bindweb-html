---
title: Offline, from a disk, on your own server
menu: Offline and portable
summary: BindWeb is a folder. Use it from a CDN, or copy it wherever you need it.
---
## From a CDN

One line, and no folder at all:

```html
<script src="https://cdn.jsdelivr.net/npm/bindweb@0.1"></script>
```

[jsDelivr](https://www.jsdelivr.com) is a free network that serves files from npm all over the world. `@0.1` means the newest version that starts with 0.1. Write the full number, `@0.1.0`, for a page that must never change. [unpkg](https://unpkg.com) works the same way: `https://unpkg.com/bindweb@0.1`.

Everything below is about using your own copy instead.

## What is in the folder

<!-- sizes -->

For writing pages you need `bindweb.js` and `toolchain`. All of it is in the [download](bindweb.zip). With your own copy, BindWeb never loads anything from other servers by itself.

## Without the internet

Put the folder `bindweb` next to your page. That is all, there is nothing that needs the network.

What does need it are things *you* ask for: packages from GitHub, JavaScript libraries from a CDN, data from a service. For the first two, build a [finished page](publish.md), which takes the packages along, and download JavaScript libraries into your folder.

## From a disk or USB stick

Double-click the page. Two limits come from the browser, not from BindWeb:

- The page cannot read other files. Keep the Nim code in the page itself, or build a finished page with `--single`.
- `fetch` to other web sites may be refused.

## One file instead of a folder

`bindweb.standalone.js` holds everything: compiler, library, runtime. It is about 3 MB.

```html
<script src="bindweb.standalone.js"></script>
```

## From another server

A page can use a `bindweb` folder that is somewhere else, for example one for your whole company or school:

```html
<script src="https://tools.example.org/bindweb/bindweb.js"></script>
```

That server has to allow it with one header for the folder: `Access-Control-Allow-Origin: *`.

## For a school or a workshop

Copy the whole [documentation](bindweb.zip) folder to a computer in the room, or to every computer. It includes the compiler, all examples and the playground, and works without the internet.

## Which browsers

BindWeb is tested with the current Chrome, Firefox and Safari engines, and works on phones and tablets.

[Finished pages](publish.md) also run in older browsers, from about 2023 on: Chrome and Edge 111, Safari 16.4, Firefox 113. *Compiling* asks more of a browser. Chrome and Edge need version 124 or newer for it, from April 2024.

## Updates

Replace the folder. Pages compile themselves again when BindWeb is new. Finished pages do not change until you build them again.
