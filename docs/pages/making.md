---
title: Making elements
summary: `html.p("Hello")` makes an element. A block after it says what goes inside.
---
```nim run name=making.nim
import bindweb

let price = 180
let card = html.div(class = "card"):
  h3 "Green tea"
  p "100 g, ", price, " yen"
  if price < 200: b "Cheap this week"
  button("Buy", on_click = echo "Bought")

display card
```

- What stands in the brackets **without** a name goes inside the element.
- What has a **name** becomes an attribute.
- An indented **block** says what is inside. There, tags need no `html.` in front, and `if`, `for`, `case` and your own procs work as everywhere.

Any tag works, also `html.svg` with pictures inside, or tags of your own: `html.my_widget()` is `<my-widget>`.

## Attributes

| In Nim | In HTML |
|---|---|
| `id = "a"`, `title = "b"`, `type = "text"` | the same |
| `class = "big red"` | `class="big red"` |
| `class = {"done": t.done, "late": days > 7}` | the classes whose value is true |
| `style = {"color": "red", "width": "50%"}` | `style="color: red; width: 50%"` |
| `disabled = t.done` | there when true, not there when false |
| `data_id = 5`, `aria_label = "Close"` | `data-id="5" aria-label="Close"` |
| `on_click = save()` | runs code. Every event works: `on_input`, `on_keydown` |

In the code of an event, `event` and `this` are there as usual. When the code sets a variable, put it in brackets: `on_click = (open = true)`. With `+=` this is not necessary.

## A block for an element that is already there

```html run name=build.html
<ul id="menu"></ul>

<script type="nim">
  import bindweb

  let drinks = {"Tea": 180, "Coffee": 320, "Water": 0}

  page["#menu"].build:
    for (name, price) in drinks:
      li:
        b name
        if price > 0: " " & $price & " yen"
        else: " for free"
</script>
```

## Parts you use again

A piece of page is just a proc that gives back an `Element`:

```nim run name=parts.nim
import bindweb

proc badge(text: string; color = "gold"): Element =
  html.span(text, style = {"background": color, "color": "black", "padding": "2px 8px", "border-radius": "9px"})

proc person(name, role: string): Element =
  html.p:
    b name
    " "
    badge(role, if role == "Boss": "tomato" else: "gold")

display person("Ada", "Boss"), person("Alan", "Team")
```

## Three words that belong to Nim

`div`, `for` and `type` mean something else in Nim. `html.div(...)` and `type = "text"` work. At the start of a line in a block, write `Div`:

```nim
html.section:
  Div(class = "row"):
    label("Name", html_for = "name")
```

Elements made this way are ordinary elements: they change when *you* change them. When a part of the page should follow your variables by itself, use a [live view](ui.md), which has the same way of writing.
