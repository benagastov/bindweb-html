---
title: Questions and answers
menu: Questions
summary: Short answers to what people ask first.
---
## Do I have to install Nim?

No. The compiler comes with BindWeb and runs in the browser. The command line tool uses the same one.

## Do I need a server?

For showing pages, any place for files is enough. For writing them, a double-click works as long as the code is inside the page. When a page loads other files, use `bindweb serve`.

## Why does nothing happen for a few seconds the first time?

The browser gets the compiler (2.1 MB) and starts it. A small note at the bottom of the page shows how far it is. The next time the page starts at once. For visitors, [build the page](publish.md).

## Can people see my code?

In a page with the compiler, yes, as with JavaScript. In a finished page they only get the compiled program. That is hard to read, but it is not a safe for secrets.

## Can I use React, Vue, Tailwind, a map, a chart library?

Style sheets like Tailwind or Bootstrap: yes, they only care about classes. Libraries that draw into an element they get, like maps, charts and editors: yes, through [JavaScript](javascript.md). Give them an element outside of `nim-app`, so that both do not change the same place. React and Vue do the same job as live views, so there is no reason to mix them.

## Does it work on phones and tablets?

Yes, also the compiler. An older phone takes a few seconds longer the first time.

## How do I stop a page from flickering before the program runs?

Live parts stay in place and only show what is fixed until the program is there. If you hide things yourself, do it in CSS and not in Nim, because CSS is there earlier.

## Can several people use the same data?

Not by itself: `remember` and `storage` belong to one browser. Use a service or a server of your own and talk to it with [`fetch`](servers.md).

## Can I use BindWeb with an AI assistant?

Yes. Give it the file [llms-full.txt](llms-full.txt), which holds this whole documentation as plain text. `bindweb check --json` tells the assistant what is wrong with its code.

## How is this different from `nim js`?

`nim js` turns Nim into JavaScript. It needs an installed compiler and a build step, and parts of the standard library behave differently there. BindWeb compiles through C to WebAssembly, needs no installation, and comes with a library for pages. If you already have a project with `nim js` and like it, there is no need to move.

## And from the BindWeb IDE?

The IDE is a place to work: files, a designer, an assistant. BindWeb for HTML is a script tag for any page, without the IDE. They share the idea and parts of the compiler, but not the library: programs are written differently.

## May I use it for work?

Yes. BindWeb has the MIT licence, and so does Nim. The C library and compiler inside it are free as well.

## Something is wrong with BindWeb itself. What now?

`bindweb.clearCache()` in the browser's console throws away kept programs, which rules out one cause. If the error box says that the *C compiler* could not finish, it is a gap in BindWeb and not your fault: the smallest page that shows it helps most to repair it.
