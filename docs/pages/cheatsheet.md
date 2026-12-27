---
title: Cheat sheet
summary: The things you look up most often, on one page.
---
## The page

```html
<script src="https://cdn.jsdelivr.net/npm/bindweb@0.1"></script>
<script src="bindweb/bindweb.js"></script>      <!-- or your own copy -->

<script type="nim"> ... </script>
<script type="nim" src="main.nim"></script>
<script type="nim" terminal> ... </script>
<script type="nim" target="out"> ... </script>
<script type="nim-config"> packages = [] </script>
<script type="nim-editor"> ... </script>
```

## Live HTML

```html
<main nim-app>
  {{ value }}
  <p nim-if="n > 5">many</p> <p nim-elif="n > 0">some</p> <p nim-else>none</p>
  <li nim-for="t in todos">{{ t.text }}</li>
  <li nim-for="i, t in todos" nim-key="t.id">
  <input nim-model="name">
  <a nim-href="link" nim-class="on: open, big: n > 9" nim-style="color: tint">
  <button nim-click="n += 1" nim-disabled="busy">
  <form nim-submit="save"> <input nim-keydown.enter="add">
</main>
```

## Elements

```nim
page["#id"]   page[".class"]   page.find("li")   "#id" in page
el.text = "x"   el.value   el.number   el.checked   el.innerHtml
el.classes.add "a"   el.classes.toggle "a"   "a" in el.classes
el.style.color = "red"   el.attrs["href"]   el.data["user-id"]
el.show   el.hide   el.focus   el.remove   el.clear
el.add x, y   el.prepend x   el.before x   el.after x   el.replace x
el.parent   el.children   el.next   el.previous   el.closest("form")
```

## Making elements

```nim
html.p("text", class = "big", on_click = go())
html.div(id = "card"):
  h2 "Title"
  if ok: p "yes"
page["#menu"].build:
  for m in menu: li m
```

## Live view in Nim

```nim
ui "#app":
  h2 "Count ", count
  input(model = name)
  button("+", on_click = count += 1)
```

## Events and time

```nim
onClick "#a": ...          onInput "#a": ...        onChange "#a": ...
onSubmit "#f": ...         onKey "Enter", "#a": ... onKey "ctrl+s": ...
whenever "pointermove", "#a": ...                   whenever "resize", window: ...
event.key  event.value  event.x  event.preventDefault()  this
every 0.5: ...    after 3: ...    eachFrame: x += speed * dt
let t = every(1): ...      t.stop()
emit "saved", data         whenever "saved": event.detail
```

## Waiting and servers

```nim
proc load() {.async.} =
  await sleep(0.5)
  let user = await fetch("/api/me").json(User)
  let saved = await fetch("/api/notes", body = note)
async: await load()
let all = await gather(@[a(), b()])
```

## Showing, asking, keeping

```nim
display x          display x, target = "#out", append = false
echo x             let name = await ask("Name? ")
remember todos     storage["a"] = "b"     storage.get("a", "")
let f = await openFile(".csv")            saveFile "a.txt", text
```

## JavaScript

```nim
window.alert "hi"             window.Date.new()
v.to(int)  v.to(string)       v.to(MyType)      toJs(x)
f(1, (width: 3))              list.map(proc (x: int): int = x * 2)
jsModule("chart")             await jsImport("https://...")      jsEval("1 + 1")
```

## Command line

```sh
node bindweb/cli.mjs new my-app
node bindweb/cli.mjs serve my-app
node bindweb/cli.mjs check my-app
node bindweb/cli.mjs build my-app --single
```
