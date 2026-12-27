# Design notes

For people who work on BindWeb. How it works for users is in `docs/pages/how.md`.

## Goals, in this order

1. A page with Nim in it works by copying one folder. No settings, no server, no network.
2. Someone who has never seen Nim understands the smallest example, and the mistakes they make.
3. A finished page is small and needs nothing.

## Decisions

**Compile, not interpret.** The compilers are 1.5 MB compressed, the library 0.5 MB. Both are only loaded when a page is new. The result is kept in IndexedDB, so a second visit loads neither.

**The compiler's memory is the cache.** `bwnim.nim` splits `nim c` into steps. After `system` and the imported modules, `nim.js` copies the whole linear memory and puts it back before each compile. This is simpler and faster than Nim's own incremental mode, and cannot go stale within a visit.

**One program per page.** All scripts and all `nim-` attributes become one Nim program (`program.js`, `templates.js`). So names are shared, types are checked in HTML too, and there is one runtime. `env` makes separate programs.

**CDN addresses.** `loader.js` knows the short forms like `https://cdn.jsdelivr.net/npm/bindweb@0.1`. The compiler is always loaded from the folder of the loader's own exact version, because a short address can mean a newer version tomorrow.

**A narrow bridge.** `runtime.js` knows how to get, set, call and convert, and nothing about single web APIs. `js.nim` holds handles with reference counts. Everything friendlier is Nim code on top (`dom.nim`, `events.nim`, ...), which users can read.

**Immediate mode for live views.** The block runs again after every turn, and `morph` in `dom.js` changes the difference. No signals, no dependency tracking, no rules about which variables count. Static parts of the HTML are handed over as text once and then skipped.

**`onClick`, not `on`.** `system.on` is a constant in Nim, so a macro of that name breaks in odd places.

**wasi-libc instead of wcc's library.** wcc's own C library has gaps that Nim programs fall into. `build-libc.mjs` takes the objects that a Nim program can ask for and rewrites them for wcc's linker, which only knows a part of the object format (`object.mjs` lists the differences).

**Two changes to the Nim compiler** (`toolchain-src/nim/page.patch`):
- `bwturn.nim`: every turn of a loop that makes closures has its own variables. In plain Nim they share them, and at the top level of a module they are even destroyed while handlers still use them. That was a real crash, not a matter of taste.
- `bwdots.nim`: `window.Event` and `event.type` are properties of a JavaScript value, although Nim has types and a proc of these names.

## Traps

- Never write `{.closure.}` on a lambda that captures nothing: Nim then compiles it with an extra parameter and calls it without, and WebAssembly refuses such a call.
- Global variables must not be destroyed at the end of the script. `bwReady` leaves with `quit(0)`.
- `-d:nimUse64BitCTime` is needed: `time_t` has 64 bits in wasi-libc.
- A `Blob` cannot be read in Safari when the page comes from a file. `archive.js` avoids it.
- `window.name` of a preview frame must be there before the frame is on the page.
- Safari keeps a `<select>` hidden for good when it is added in the same moment in which its parent becomes visible. `page.js` settles the style in between (`uncover`).
- Stack: the Nim compiler needs 300 to 400 KB in WebKit, and a worker on an iPad has 512 KB. Chromium before version 124 needs up to 2.4 MB, more than its workers have. `client.js` tries once more on the page's own thread, and the command line tool uses a thread with 16 MB. To test with small stacks: `(ulimit -s 512; ENGINE=webkit node tests/run.mjs examples)`.
- In tests, a failing page usually says why in `t.errors()`, the text of the error box.

## Ideas for later

- Programs in a worker, for long calculations
- An optimiser for finished pages in the browser (Binaryen is about 5 MB)
- Keeping the compiler's prepared memory between visits
- A catalogue of packages that are known to work
