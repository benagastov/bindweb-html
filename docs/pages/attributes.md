---
title: HTML attributes
summary: Every `nim-` attribute, and exactly what it does.
---
Attributes for events work everywhere on the page. All others, and `{{ }}`, work inside an element with `nim-app`.

## Showing

**`{{ expression }}`** in text shows a value. Text is always shown as it is; code only when the value is of type `Html`. An `Element` is put in place. In an attribute without `nim-`, `{{ }}` puts the value into the text: `class="row {{ kind }}"`.

**`nim-text="x"`** fills the element with a value, **`nim-html="code"`** with HTML code. Never use the second one with text from visitors.

## Structure

**`nim-if="condition"`**, **`nim-elif="condition"`**, **`nim-else`** put an element on the page or not. They must follow each other directly.

**`nim-for="item in items"`** repeats an element. Everything that Nim's `for` can loop over works: lists, `0 ..< 10`, tables with `key, value in table`, lists with the position as `i, item in items`, your own iterators, and enum types. `nim-for` and `nim-if` on the same element: the loop is outside, the condition is checked for every item.

**`nim-key="item.id"`** tells the items of a loop apart when their order changes. Without it, the first row stays the first row and gets new contents. Usually that is fine.

**`<template nim-for="...">`** repeats what is inside without an element around it.

**`nim-show="condition"`** hides the element with the attribute `hidden`. It stays on the page.

## Looks

**`nim-class="name: condition, other: condition"`** adds classes. Without a colon it is one expression, a text with names or a list: `nim-class="size & &quot; row&quot;"`.

**`nim-style="width: value, color: value"`** sets style rules. Without a colon it is one text with all rules.

The normal `class` and `style` stay beside them.

## Inputs

**`nim-model="variable"`** ties an input, textarea or select to a variable:

| Type of the variable | |
|---|---|
| `string` | the text |
| whole numbers, `float` | the number, 0 when the field is empty |
| `bool` | whether a checkbox is on |
| enum | the value with this name, for a select or radio buttons |

For radio buttons, give every button its `value` and the same `nim-model`.

## Attributes with a value

`nim-` in front of the name of any normal attribute sets it from an expression: `nim-href`, `nim-src`, `nim-title`, `nim-value`, `nim-disabled`, `nim-hidden`, `nim-width`, `nim-aria-label`, `nim-data-id`. With a `bool`, the attribute is there or not.

A few names, like `command`, belong to an attribute and an event. `nim-attr-command` always means the attribute, `nim-on-command` always the event.

## Events

**`nim-click="code"`**, and the same with every other event of the browser: `nim-input`, `nim-change`, `nim-submit`, `nim-keydown`, `nim-pointerdown`, `nim-dblclick`, `nim-focus` ... For events of your own, write `on` in between: `nim-on-saved`.

The code is one of these:

- the name of a proc: `nim-click="save"`. It may take the event, and the element.
- any code: `nim-click="items.delete i"`, `nim-click="open = not open"`
- several steps: `nim-click="add(); text = &quot;&quot;"`

`event` and `this` are there. The code may use `await`.

After dots:

| | |
|---|---|
| `.enter`, `.escape`, `.tab`, `.space`, `.up`, `.down`, `.left`, `.right`, `.a`, `.ctrl+s` | only for this key |
| `.prevent` | not what the browser would do. For `nim-submit` this is always so. |
| `.stop` | the elements around are not told |
| `.once` | only the first time |
| `.self` | only when the event is about this element itself |
| `.window` | listen on the window: `nim-keydown.window.escape="close"` |

## Elements that come later

Outside of live parts, `nim-click` also works on elements that your program adds later, as long as the same code was somewhere on the page when it was compiled. For new elements it is simpler to give them a handler in Nim: `html.button("x", on_click = ...)`.
