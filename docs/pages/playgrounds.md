---
title: CodePen, JSFiddle and other playgrounds
menu: CodePen and others
summary: One line makes Nim work wherever you can write HTML.
---
Paste this into the HTML field of any playground:

```html
<script src="https://cdn.jsdelivr.net/npm/bindweb@0.1"></script>

<main nim-app>
  <h1>{{ count }}</h1>
  <button nim-click="count += 1">+</button>
</main>

<script type="nim">
  var count = 0
</script>
```

That is a complete program. There is nothing to choose in the settings of the playground: no preprocessor, no framework, no build step. The first run takes a few seconds, because the browser gets the compiler (2.1 MB). It is kept for the next time.

## From this playground to theirs

In [our playground](playground.html), **Take it along** has buttons that open your page in CodePen or JSFiddle, with HTML and CSS in the right fields. The examples can go the same way: open one, for example the [to-do list](playground.html#example=todo), and take it along.

## Where it works

| | |
|---|---|
| [JSFiddle](https://jsfiddle.net) | Everything goes into the HTML field. CSS may go into the CSS field. |
| [CodePen](https://codepen.io/pen/) | The same. |
| Playgrounds for whole pages, like [JS Bin](https://jsbin.com) or [LiveWeave](https://liveweave.com) | Paste the whole page. |
| Tools that show HTML from an AI assistant | They work when the tool allows scripts from `cdn.jsdelivr.net` and WebAssembly. Some do not. |
| A blog or a course page | They work when you may add script tags. To let readers change the code, use [the editor](editor.md). |

In general, a playground needs to allow two things: scripts from a CDN, and WebAssembly.

The JavaScript field stays empty. If you do want JavaScript next to your Nim code, both see the same page, and [each can call the other](javascript.md).

## When it does not run

- **Nothing happens, and `{{ count }}` stays as it is.** The playground blocks scripts from other servers. The browser's console says so.
- **"The compiler did not start".** The playground forbids workers or WebAssembly. Build a [finished page](publish.md) and paste that: it needs WebAssembly, but no compiler.
- **Saved data is gone.** Some playgrounds run pages without storage. `remember` works there, but only until the page is closed.

## Make a playground of your own

The compiler, the editor with its preview, and the error messages are all part of `bindweb.js`:

```html
<script src="https://cdn.jsdelivr.net/npm/bindweb@0.1"></script>

<bindweb-editor name="hello.html" side style="height: 24rem"><pre>
&lt;main nim-app>
  &lt;button nim-click="n += 1">{{ n }}&lt;/button>
&lt;/main>
&lt;script type="nim">var n = 0&lt;/script>
</pre></bindweb-editor>
```

`side` puts the result beside the code. [The editor](editor.md) lists all options. If you have an editor already, use the compiler alone:

```js
const { ok, report } = await bindweb.compile('echo "hi', { name: 'main' });
if (!ok) console.log(report.title, report.hint, report.place);

const program = await bindweb.run('echo 1 + 1', { target: 'out', terminal: true });
program.stop();
```

More under [Scripts and the JavaScript side](script.md). The playground on this site is a page like any other, and [written in Nim](https://github.com/benagastov/bindweb-html/blob/main/docs/theme/playground.html).
