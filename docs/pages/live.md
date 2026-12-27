---
title: Live views in HTML
summary: Write `{{ count }}` into the page and it stays up to date. No code needed to change the page.
---
An element with `nim-app` is live. Inside it you can use the names of your Nim program.

```html run name=shopping.html
<main nim-app>
  <h2>Shopping</h2>
  <form nim-submit="add">
    <input nim-model="text" placeholder="What do we need?">
    <button>Add</button>
  </form>

  <ul>
    <li nim-for="i, item in items" nim-class="got: item.got">
      <label><input type="checkbox" nim-model="item.got"> {{ item.name }}</label>
      <button nim-click="items.delete i">Remove</button>
    </li>
  </ul>

  <p nim-if="items.len == 0">Nothing to buy.</p>
  <p nim-else>{{ items.len }} things</p>
</main>

<style>.got { opacity: .5; text-decoration: line-through; }</style>

<script type="nim">
  import bindweb

  type Item = ref object
    name: string
    got: bool

  var text = ""
  var items = @[Item(name: "Bread"), Item(name: "Milk", got: true)]

  proc add() =
    if text != "": items.add Item(name: text)
    text = ""
</script>
```

## How it stays up to date

After every event, timer tick and answer from a server, BindWeb works out what the live part should look like now, compares that with the page, and changes only what differs. You change variables, nothing else. The cursor, the text someone is typing and the scroll position stay where they are.

## Everything there is

| | |
|---|---|
| `{{ total * 2 }}` | shows a value: a text, a number, an element, `Html` |
| `title="Hello {{ name }}"` | also inside any attribute |
| `nim-if="n > 0"`, `nim-elif`, `nim-else` | shows an element, or the next one |
| `nim-for="t in todos"` | repeats an element. Also `i, t in todos` and `key, value in table` |
| `nim-show="open"` | hides the element, but keeps it |
| `nim-text="name"`, `nim-html="code"` | fills the element |
| `nim-class="done: t.done, late: t.days > 7"` | adds the classes that are true |
| `nim-style="width: $percent & &quot;%&quot;"` | sets style rules |
| `nim-model="name"` | ties an input, select or textarea to a variable |
| `nim-href="link"`, `nim-disabled="busy"`, `nim-value="x"` | sets any attribute |
| `nim-click="count += 1"` | runs code on an event |
| `nim-key="t.id"` | says which item is which when a list changes its order |

The full list with all details is under [HTML attributes](attributes.md).

## Inputs

`nim-model` works in both directions. When someone types, the variable changes. When the program changes the variable, the input shows it. When an input also has `nim-input` or `nim-change`, that code runs afterwards and sees the new value. The type of the variable decides what arrives:

```html run name=model.html
<main nim-app>
  <p><input nim-model="name"> <input type="number" nim-model="age"> <input type="range" min="1" max="10" nim-model="cups"></p>
  <p><label><input type="checkbox" nim-model="sugar"> Sugar</label>
  <label nim-for="s in [&quot;S&quot;, &quot;M&quot;, &quot;L&quot;]"><input type="radio" name="size" nim-value="s" nim-model="size"> {{ s }}</label></p>
  <p><select nim-model="kind"><option nim-for="k in Kind" nim-value="k">{{ k }}</option></select></p>
  <p>{{ name }}, {{ age + 1 }} next year: {{ cups }} x {{ size }} {{ kind }}, sugar: {{ sugar }}</p>
</main>

<script type="nim">
  type Kind = enum green, black, herbal
  var name = "Ada"
  var age = 36
  var cups = 2
  var sugar = false
  var size = "M"
  var kind = black
</script>
```

## Events

`nim-` and the name of an event: `nim-click`, `nim-input`, `nim-keydown`, `nim-pointermove`. With words after a dot:

| | |
|---|---|
| `nim-keydown.enter="add"` | only for this key. Also `.escape`, `.space`, `.up`, `.ctrl+s` |
| `nim-click.prevent="..."` | without what the browser would do |
| `nim-click.stop="..."` | without telling the elements around |
| `nim-click.once="..."` | only the first time |
| `nim-click.self="..."` | only on the element itself, not on things inside |
| `nim-resize.window="..."` | an event of the window |

The code can be the name of a proc, a call, or a few lines separated by `;`. `event` and `this` are there too.

## Items that can change

In a list whose items people can change, like `item.got` above, make the type a `ref object`. A plain `object` in a loop is a copy, and Nim does not let you change it.

## Quotes in attributes

An attribute that stands in `"..."` cannot contain `"` itself. Put the outer quotes as `'...'`, write `&quot;`, or give the value a name in the program, which is usually the nicest:

```html
<li nim-class='chosen: view == "all"'>
<li nim-class="chosen: isChosen(item)">
```

## Several live parts

A page can have several elements with `nim-app`. They share the program, so a click in one can change the other.

If you like it better to write the page in Nim itself, the same thing exists as [`ui`](ui.md).
