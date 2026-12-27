---
title: The page and its elements
menu: Elements
summary: Find elements with `page["#id"]`, read them, change them, and put new ones in.
---
`page` is the page your program runs in. A selector in square brackets gives you an element, with the same selectors that CSS uses.

```html run name=elements.html
<h2 id="title">Tea</h2>
<ul id="list">
  <li class="kind">Green</li>
  <li class="kind">Black</li>
</ul>

<script type="nim">
  import bindweb

  page["#title"].text = "Tea and coffee"
  page["#list"].add html.li("Espresso", class = "kind")

  for item in page.find(".kind"):
    item.text = item.text & " (" & $item.text.len & " letters)"
</script>
```

## Finding

| | |
|---|---|
| `page["#title"]` | the element with this id |
| `page["title"]` | the same: a plain name is looked up as an id first, then as a tag |
| `page[".kind"]` | the first element with this class |
| `page["form input[name=mail]"]` | any CSS selector |
| `page.find(".kind")` | all matches, as a list |
| `"#title" in page` | whether there is one |
| `list["li"]`, `list.find("li")` | the same, but inside an element |

An element that is not there is a mistake, and BindWeb says so at once: *Nothing on the page matches "#titel". Did you mean "#title"?* When it is fine that something is missing, ask first: `if "#title" in page:`.

From one element to the next: `el.parent`, `el.children`, `el.next`, `el.previous`, and `el.closest("form")` for the nearest one around it.

## Text and HTML

```nim run name=safe-text.nim
import bindweb

let box = html.div()
display box
box.text = "<b>Just text</b>, nobody can put code into your page."
box.add html.br(), Html("<b>HTML code</b> that you wrote yourself.")
```

`text` is always shown exactly as it is. Only `innerHtml` and values marked as `Html` are read as code. Never use those with text from visitors.

## Values of inputs

| | |
|---|---|
| `el.value` | the text in an input, or what is chosen in a select |
| `el.number` | the same as a number, 0 when there is none |
| `el.checked` | whether a checkbox is on |

All three can be set too: `page["#name"].value = "Ada"`. If your page has many inputs, [live views](live.md) connect them to variables for you.

## Looks

```nim run name=looks.nim
import bindweb

page.addStyle ".warm { background: gold; color: black; padding: .3em .6em; }"
let word = html.span("Style me")
display word

word.classes.add "warm"
word.style.fontSize = "1.6rem"
word.style["border-radius"] = "8px"
echo word.classes, " ", "warm" in word.classes
```

`classes` works like a set: `add`, `remove`, `toggle`, `in`. `style` holds rules for this one element. Write names as in CSS, `el.style["font-size"]`, or as one word, `el.style.fontSize`.

To show or hide something: `el.hide`, `el.show`, or `el.hidden = true`.

## Attributes

`el.attrs["href"]` reads an attribute the way it is written in the HTML, and sets it. The common ones have names of their own: `id`, `title`, `href`, `src`, `name`, `placeholder`, `disabled`. For `data-user-id="7"` there is `el.data["user-id"]`.

## Putting elements in, taking them out

| | |
|---|---|
| `el.add x, y` | at the end; `el.append` is the same |
| `el.prepend x` | at the start |
| `el.before x`, `el.after x` | next to it |
| `el.replace x` | in its place |
| `el.remove` | take it off the page |
| `el.clear` | remove everything inside |
| `el.clone` | a copy |

What you put in can be an element, a text, a number, `Html`, or a list of these. [Making elements](making.md) shows how to create new ones.

## Lists of elements

`page.find` gives a normal Nim list, so everything for lists works. A few things work on the whole list at once: `page.find(".ad").hide`, `.show`, `.remove`, `.addClass("old")`, `.removeClass("old")`.

## The page itself

`page.title` is the title in the browser's tab. `page.url` is the address, `page.query("name")` reads `?name=Ada` from it, and `page.go "other.html"` opens another page.

## When something is not here

Every element has `js`, the real thing behind it. Use it for whatever this page does not mention:

```nim
page["#log"].js.scrollTop = 0
let canvas = page["#field"].js.getContext("2d")
```

[JavaScript from Nim](javascript.md) explains how that works.
