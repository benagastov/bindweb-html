---
title: Live views in Nim
summary: `ui` describes a part of the page in Nim. It is drawn again whenever something happened.
---
```nim run name=ui.nim
import bindweb

var names = @["Ada", "Alan"]
var text = ""

ui:
  h3 names.len, " people"
  ul:
    for i, name in names:
      li(name, " "):
        button("Remove", on_click = names.delete i)
  input(placeholder = "Name", model = text)
  button("Add", disabled = text == "", on_click = (names.add text; text = ""))
```

The block is ordinary Nim code with [elements](making.md) in it. It says what the page should look like **now**. BindWeb runs it again after every event and updates what changed.

- `ui:` appears where the script is.
- `ui "#app":` fills the element with this id.

## Two things that only live views have

`model = text` ties an input to a variable, like `nim-model` in HTML. It works with text, numbers, `bool` and enums.

`key = item.id` tells which item is which, when a list can change its order and the items hold something that must not get mixed up, like a half-typed text:

```nim
for t in todos:
  li(key = t.id):
    input(model = t.text)
```

## Splitting a big view

Take parts out into procs that give back an `Element`. They can use everything a view can:

```nim run name=ui-parts.nim
import bindweb
import std/strutils

type Product = ref object
  name: string
  price, count: int

var shop = @[Product(name: "Green tea", price: 180), Product(name: "Cup", price: 950)]

proc row(p: Product): Element =
  html.tr:
    td p.name
    td p.price
    td:
      button("-", disabled = p.count == 0, on_click = p.count -= 1)
      span " ", p.count, " "
      button("+", on_click = p.count += 1)

proc total(): int =
  for p in shop: result += p.price * p.count

ui:
  table(class = "bw-table"):
    for p in shop: row(p)
  p "Together: ", ($total()).insertSep(','), " yen"
```

## In HTML or in Nim?

Both are the same machinery, and you can use both on one page. HTML with `nim-app` suits pages with a lot of design and text. `ui` suits tools and small widgets, and views that are mostly logic.

## Changes from outside

A view is drawn again after everything BindWeb knows about: events, timers, futures. If JavaScript code of your own changes something that the view shows, call `refresh()`.
