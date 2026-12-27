## The page and its elements.
##
## ```nim
## import bindweb
##
## page.title = "Shopping"
## page["#name"].text = "Ada"
## page["#list"].append "milk"
## for row in page.find("tr.done"):
##   row.classes.add "faded"
## ```
##
## `page["#name"]` gives one element and stops with a clear message when there is
## none. `page.find(".card")` gives all of them, as an ordinary `seq`.

import js

type
  Element* = object
    ## One element of the page. Copies refer to the same element.
    js*: JsValue
      ## The JavaScript object behind it, for anything this module does not have:
      ## `el.js.scrollTop = 0`.

  Page* = object
    ## The type of `page`.

  ClassList* = object
    ## An element's classes, see `classes <#classes,Element>`_.
    list: JsValue

  Style* = object
    ## An element's own style, see `style <#style,Element>`_.
    rules: JsValue

  Attrs* = object
    ## An element's attributes, see `attrs <#attrs,Element>`_.
    el: JsValue

  Data* = object
    ## An element's `data-` attributes, see `data <#data,Element>`_.
    el: JsValue

  Html* = distinct string
    ## Text that is HTML code. Plain strings are always shown as they are, so
    ## nothing a visitor types can become part of the page by accident.

  Rect* = object
    ## Where an element is in the window, in pixels.
    x*, y*, width*, height*: float

const page* = Page()
  ## The page this program runs in.

proc element*(v: JsValue): Element = Element(js: v)
  ## A JavaScript element as an `Element`.
proc toJs*(el: Element): JsValue = el.js
proc `==`*(a, b: Element): bool = a.js == b.js
proc isNone*(el: Element): bool = el.js.isNone
  ## Whether there is no element here.
proc `$`*(el: Element): string =
  ## The element's opening tag, for messages: `<button id="save">`.
  helpers.stringArgs("label", toArg(el.js))

# ---- finding ------------------------------------------------------------------

proc findOne(root: JsValue; selector: string): Element =
  element helpers.callArgs("find", toArg(root), toArg(selector))
proc findAll(root: JsValue; selector: string): seq[Element] =
  let list = helpers.callArgs("findAll", toArg(root), toArg(selector))
  for i in 0 ..< list.len: result.add element(list[i])

proc `[]`*(p: Page; selector: string): Element =
  ## The first element that matches a CSS selector. A plain name is an id, or
  ## else a tag: `page["total"]` is `page["#total"]`, `page["h1"]` the first
  ## heading. Raises `JsError` when nothing matches.
  findOne(null, selector)
proc find*(p: Page; selector: string): seq[Element] =
  ## All elements that match a CSS selector, in the order of the page.
  findAll(null, selector)
proc contains*(p: Page; selector: string): bool =
  ## Whether anything matches: `if "#total" in page: ...`
  helpers.boolArgs("exists", toArg(null), toArg(selector))

proc `[]`*(el: Element; selector: string): Element = findOne(el.js, selector)
  ## The first match inside this element.
proc find*(el: Element; selector: string): seq[Element] = findAll(el.js, selector)
  ## All matches inside this element.
proc contains*(el: Element; selector: string): bool =
  helpers.boolArgs("exists", toArg(el.js), toArg(selector))
proc matches*(el: Element; selector: string): bool = el.js.boolArgs("matches", toArg(selector))
  ## Whether this element itself matches a selector.
proc closest*(el: Element; selector: string): Element =
  ## This element or the nearest one around it that matches. Check `isNone`.
  element el.js.callArgs("closest", toArg(selector))
proc parent*(el: Element): Element = element el.js.getProp("parentElement")
  ## The element around this one.
proc children*(el: Element): seq[Element] =
  ## The elements directly inside this one.
  let list = helpers.callArgs("children", toArg(el.js))
  for i in 0 ..< list.len: result.add element(list[i])
proc next*(el: Element): Element = element el.js.getProp("nextElementSibling")
  ## The element after this one, with the same parent. Check `isNone`.
proc previous*(el: Element): Element = element el.js.getProp("previousElementSibling")
  ## The element before this one, with the same parent. Check `isNone`.

# ---- making and placing ------------------------------------------------------------

proc newElement*(tag: string): Element = element helpers.callArgs("create", toArg(tag))
  ## A new element that is not on the page yet. There is a shorter way:
  ## `html.h1("Hello", class = "big")`.
proc newText*(text: string): JsValue = document.callArgs("createTextNode", toArg(text))
  ## A piece of text as a node of the page.

proc nodeOf*(x: Element): JsValue = x.js
proc nodeOf*(x: JsValue): JsValue = x
proc nodeOf*(x: string): JsValue = toJs(x)
proc nodeOf*(x: SomeNumber | bool | char | enum | set | tuple | object): JsValue = toJs($x)
proc nodeOf*(x: Html): JsValue = helpers.callArgs("parse", toArg(string(x)))
proc nodeOf*[T](list: openArray[T]): JsValue =
  ## What can be inside an element: another element, text, a number, `Html`, or a
  ## list of these. For the library's own modules.
  result = document.callArgs("createDocumentFragment")
  for x in list: result.runArgs("append", toArg(nodeOf(x)))

proc append*(el: Element; children: varargs[JsValue, nodeOf]) =
  ## Put one or more things at the end of an element: elements, text, numbers,
  ## `Html` or lists of these. `page["#list"].append(html.li("milk"), "or tea")`
  for c in children: el.js.runArgs("append", toArg(c))
proc add*(el: Element; children: varargs[JsValue, nodeOf]) = el.append(children)
  ## The same as `append`, with the name that Nim's lists use.
proc put*[T](el: Element; child: T) = el.js.runArgs("append", toArg(nodeOf(child)))
  ## Add one thing. For the library's own modules.

proc prepend*(el: Element; child: Element | string) = el.js.runArgs("prepend", toArg(nodeOf(child)))
  ## Put something at the start of an element.
proc before*(el: Element; other: Element | string) = el.js.runArgs("before", toArg(nodeOf(other)))
  ## Put something in front of this element.
proc after*(el: Element; other: Element | string) = el.js.runArgs("after", toArg(nodeOf(other)))
  ## Put something behind this element.
proc replace*(el: Element; other: Element | string) = el.js.runArgs("replaceWith", toArg(nodeOf(other)))
  ## Put something in the place of this element.
proc remove*(el: Element) = el.js.runArgs("remove")
  ## Take the element off the page.
proc clear*(el: Element) = el.js.runArgs("replaceChildren")
  ## Remove everything inside the element.
proc clone*(el: Element; deep = true): Element = element el.js.callArgs("cloneNode", toArg(deep))
  ## A copy of the element, with everything inside it.

# ---- content -------------------------------------------------------------------------

proc text*(el: Element): string = el.js.getString("textContent")
  ## The text inside the element, without tags.
proc `text=`*(el: Element; value: string) = el.js.setArg("textContent", toArg(value))
proc `text=`*(el: Element; value: SomeNumber | bool | char) = el.text = $value
proc innerHtml*(el: Element): string = el.js.getString("innerHTML")
  ## The HTML code inside the element.
proc `innerHtml=`*(el: Element; code: string) = el.js.setArg("innerHTML", toArg(code))
  ## Replace what is inside by HTML code. Never use this with text from a
  ## visitor or a server you do not trust; use `text` for that.

proc value*(el: Element): string = el.js.getString("value")
  ## What is typed or chosen in an input, textarea or select.
proc `value=`*(el: Element; value: string) = el.js.setArg("value", toArg(value))
proc `value=`*(el: Element; value: SomeNumber) = el.value = $value
proc number*(el: Element): float =
  ## The number typed into an input, 0 when it is empty or not a number.
  result = el.js.getFloat("valueAsNumber")
  if result != result:
    result = window.floatArgs("parseFloat", toArg(el.value))
    if result != result: result = 0.0
proc checked*(el: Element): bool = el.js.getBool("checked")
  ## Whether a checkbox or radio button is on.
proc `checked=`*(el: Element; on: bool) = el.js.setArg("checked", toArg(on))

# ---- properties -----------------------------------------------------------------------

template stringProperty(name, jsName: untyped; docs: static string) =
  proc name*(el: Element): string = el.js.getString(astToStr(jsName))
  proc `name=`*(el: Element; value: string) = el.js.setArg(astToStr(jsName), toArg(value))
template boolProperty(name, jsName: untyped) =
  proc name*(el: Element): bool = el.js.getBool(astToStr(jsName))
  proc `name=`*(el: Element; on: bool) = el.js.setArg(astToStr(jsName), toArg(on))

stringProperty(id, id, "")
stringProperty(title, title, "")
stringProperty(href, href, "")
stringProperty(src, src, "")
stringProperty(placeholder, placeholder, "")
stringProperty(name, name, "")
boolProperty(hidden, hidden)
boolProperty(disabled, disabled)
boolProperty(draggable, draggable)

proc tagName*(el: Element): string =
  ## The tag's name in small letters: "div", "button".
  el.js.getString("localName")
proc rect*(el: Element): Rect =
  ## Position and size in the window, in pixels.
  let r = el.js.callArgs("getBoundingClientRect")
  Rect(x: r.getFloat("x"), y: r.getFloat("y"), width: r.getFloat("width"), height: r.getFloat("height"))

proc show*(el: Element) = el.hidden = false
  ## Make a hidden element visible.
proc hide*(el: Element) = el.hidden = true
  ## Hide the element; it stays in the page.
proc focus*(el: Element) = el.js.runArgs("focus")
  ## Put the cursor (the keyboard) in this element.
proc blur*(el: Element) = el.js.runArgs("blur")
  ## Take the cursor away.
proc click*(el: Element) = el.js.runArgs("click")
  ## Act as if the element was clicked.
proc selectText*(el: Element) = el.js.runArgs("select")
  ## Select the text in an input.
proc scrollIntoView*(el: Element; smooth = true) =
  ## Scroll the page until the element can be seen.
  el.js.runArgs("scrollIntoView", argOf(jsObject({
    "behavior": toJs(if smooth: "smooth" else: "auto"), "block": toJs("nearest")})))

# ---- classes ------------------------------------------------------------------------------

proc classes*(el: Element): ClassList = ClassList(list: el.js.getProp("classList"))
  ## The element's classes. They work like a set:
  ## `el.classes.add "big"`, `if "big" in el.classes: ...`.
proc `classes=`*(el: Element; names: string) = el.js.setArg("className", toArg(names))
proc `classes=`*(el: Element; names: openArray[string]) =
  var all = ""
  for i, n in names: (if i > 0: all.add ' '); all.add n
  el.classes = all
proc add*(c: ClassList; names: varargs[string]) =
  for n in names: c.list.runArgs("add", toArg(n))
proc remove*(c: ClassList; names: varargs[string]) =
  for n in names: c.list.runArgs("remove", toArg(n))
proc toggle*(c: ClassList; name: string): bool {.discardable.} =
  ## Add the class if it is missing, remove it if it is there. Gives back
  ## whether it is there now.
  c.list.boolArgs("toggle", toArg(name))
proc toggle*(c: ClassList; name: string; on: bool) = c.list.runArgs("toggle", toArg(name), toArg(on))
  ## Add the class when `on` is true, remove it when it is false.
proc contains*(c: ClassList; name: string): bool = c.list.boolArgs("contains", toArg(name))
proc len*(c: ClassList): int = c.list.len
iterator items*(c: ClassList): string =
  for i in 0 ..< c.list.len: yield $c.list[i]
proc `$`*(c: ClassList): string = c.list.getString("value")

# ---- style -----------------------------------------------------------------------------------

proc cssName*(name: string): string =
  ## `fontSize` and `font_size` are both `font-size` in CSS.
  for i, c in name:
    if c in {'A'..'Z'}:
      result.add '-'
      result.add chr(ord(c) + 32)
    elif c == '_' and i > 0: result.add '-'
    else: result.add c

proc style*(el: Element): Style = Style(rules: el.js.getProp("style"))
  ## The element's own style: `el.style["color"] = "red"`, or
  ## `el.style.color = "red"`.
proc `[]`*(s: Style; name: string): string = s.rules.stringArgs("getPropertyValue", toArg(cssName(name)))
proc `[]=`*(s: Style; name, value: string) =
  ## Set one rule. An empty value removes it.
  if value.len == 0: s.rules.runArgs("removeProperty", toArg(cssName(name)))
  else: s.rules.runArgs("setProperty", toArg(cssName(name)), toArg(value))
proc `[]=`*(s: Style; name: string; value: SomeNumber) = s[name] = $value
proc del*(s: Style; name: string) = s[name] = ""
proc contains*(s: Style; name: string): bool = s[name].len > 0

{.push experimental: "dotOperators".}
template `.`*(s: Style; name: untyped): string = s[astToStr(name)]
template `.=`*(s: Style; name, value: untyped) = s[astToStr(name)] = value
{.pop.}

# ---- attributes ---------------------------------------------------------------------------------

proc attrs*(el: Element): Attrs = Attrs(el: el.js)
  ## The attributes as they are written in HTML: `el.attrs["href"]`.
proc `[]`*(a: Attrs; name: string): string =
  ## An attribute, "" when it is missing.
  a.el.stringArgs("getAttribute", toArg(name))
proc `[]=`*(a: Attrs; name, value: string) = a.el.runArgs("setAttribute", toArg(name), toArg(value))
proc del*(a: Attrs; name: string) = a.el.runArgs("removeAttribute", toArg(name))
proc contains*(a: Attrs; name: string): bool = a.el.boolArgs("hasAttribute", toArg(name))

proc data*(el: Element): Data = Data(el: el.js)
  ## The `data-` attributes: `el.data["user-id"]` is `data-user-id`.
proc `[]`*(d: Data; name: string): string = d.el.stringArgs("getAttribute", toArg("data-" & cssName(name)))
proc `[]=`*(d: Data; name, value: string) = d.el.runArgs("setAttribute", toArg("data-" & cssName(name)), toArg(value))
proc `[]=`*(d: Data; name: string; value: SomeNumber | bool) = d[name] = $value
proc contains*(d: Data; name: string): bool = d.el.boolArgs("hasAttribute", toArg("data-" & cssName(name)))

# ---- the page itself --------------------------------------------------------------------------------

proc body*(p: Page): Element = element document.getProp("body")
proc head*(p: Page): Element = element document.getProp("head")
proc title*(p: Page): string = document.getString("title")
proc `title=`*(p: Page; value: string) = document.setArg("title", toArg(value))
proc append*(p: Page; children: varargs[JsValue, nodeOf]) = p.body.append(children)
  ## Put something at the end of the page.
proc url*(p: Page): string = window.getProp("location").getString("href")
  ## The page's address.
proc go*(p: Page; url: string) = window.getProp("location").setArg("href", toArg(url))
  ## Go to another address.
proc query*(p: Page; name: string; default = ""): string =
  ## A value from the address: for `page.html?name=Ada`, `page.query("name")` is
  ## "Ada".
  let params = window.getProp("URLSearchParams").newArgs(toArg(window.getProp("location").getString("search")))
  if params.boolArgs("has", toArg(name)): params.stringArgs("get", toArg(name)) else: default
proc addStyle*(p: Page; css: string) =
  ## Add CSS rules to the page.
  let el = newElement("style")
  el.text = css
  p.head.add el

# ---- many elements at once ------------------------------------------------------------------------------

proc hide*(all: openArray[Element]) = (for el in all: el.hide)
proc show*(all: openArray[Element]) = (for el in all: el.show)
proc remove*(all: openArray[Element]) = (for el in all: el.remove)
proc addClass*(all: openArray[Element]; name: string) = (for el in all: el.classes.add name)
  ## Add a class to every element of a list.
proc removeClass*(all: openArray[Element]; name: string) = (for el in all: el.classes.remove name)
  ## Remove a class from every element of a list.
