---
title: An editor for your page
menu: The editor
summary: Let visitors change and run code, as on this page. Good for lessons, documentation and blogs.
---
```html
<script type="nim-editor" name="hello.nim">
  import bindweb
  display "Change me!"
</script>
```

becomes this:

```nim run name=hello.nim
import bindweb
display "Change me!"
```

The compiler is only loaded when someone presses **Run** for the first time.

## A whole page in the editor

When the code starts with `<`, it is a page: HTML with Nim in it. The result then appears in a frame of its own, so it cannot disturb the page around it. HTML does not allow a `</script>` inside a script, so this form uses an element, with the special characters escaped:

```html
<bindweb-editor name="counter.html"><pre>
&lt;main nim-app>
  &lt;button nim-click="n += 1">{{ n }}&lt;/button>
&lt;/main>
&lt;script type="nim">var n = 0&lt;/script>
</pre></bindweb-editor>
```

Or load the code from a file: `<bindweb-editor src="counter.html"></bindweb-editor>`.

## Options

| Attribute | |
|---|---|
| `name="hello.nim"` | the title above the code |
| `src="hello.nim"` | takes the code from a file |
| `run` | runs at once, without a click |
| `readonly` | the code can be run, but not changed |
| `side` | the result stands beside the code. Give the element a height. |
| `keep="lesson-1"` | changes are still there on the next visit |
| `theme="dark"` | `light` or `dark`. Without it, the visitor's own choice counts. |
| `sandbox="allow-scripts"` | for pages in the editor: shut the frame off from your web site. Use it for code that comes from other people. |

## Keys

| | |
|---|---|
| <kbd>Ctrl</kbd> <kbd>Enter</kbd> | run |
| <kbd>Tab</kbd>, <kbd>Shift</kbd> <kbd>Tab</kbd> | indent the selected lines, or back |
| <kbd>Ctrl</kbd> <kbd>/</kbd> | turn lines into comments, or back |
| <kbd>Esc</kbd>, then <kbd>Tab</kbd> | leave the editor with the keyboard |

## From JavaScript

```js
const editor = document.querySelector('bindweb-editor');
editor.value = 'echo 1';                    // read or set the code
await editor.run();
editor.addEventListener('change', () => save(editor.value));
```

## Colours

The editor, the terminal and the error box take their colours from CSS variables, which you can set for the whole page: `--bw-accent`, `--bw-ink`, `--bw-paper`, `--bw-soft`, `--bw-line`, `--bw-keyword`, `--bw-string`, `--bw-number`, `--bw-comment`, `--bw-type`. `--bw-editor-height` limits the height.
