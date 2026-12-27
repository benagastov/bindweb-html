# Changes

## 0.1.1 (27 December 2026)

- fixed: a JavaScript module with a default and other names could not be called ("{} is not a function"), for example `canvas-confetti`
- four examples from the first BindWeb: two buttons (JavaScript and Nim), rotating squares, follow the pointer, hashes with a package from GitHub
- tests with real libraries from the internet

## 0.1.0 (27 December 2026)

First version.

- Nim in `<script type="nim">`, compiled in the browser; settings, several files, GitHub packages, JavaScript modules
- live views in HTML (`nim-app`, `{{ }}`, `nim-if`, `nim-for`, `nim-model`, `nim-click` ...) and in Nim (`ui`)
- elements, events, timers, `display`, terminal, `async`/`await`, `fetch`, WebSocket, storage, files
- error messages in plain words, with the line
- code editor for pages, with previews
- command line tool: `new`, `serve`, `check`, `build`; finished pages also from the browser
- short addresses for jsDelivr and unpkg; works in CodePen, JSFiddle and shut-off frames
- documentation with live examples, a playground that hands pages to CodePen and JSFiddle, 21 example pages
