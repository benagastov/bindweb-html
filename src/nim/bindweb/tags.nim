## Making elements in Nim.
##
## ```nim
## import bindweb
##
## let card = html.div(class = "card"):
##   h2 "Milk"
##   p "2 bottles, ", price, " yen"
##   button("Buy", on_click = buy)
##
## page.append card
## ```
##
## `html.h1("Title")` makes any tag. What stands in the brackets without a name
## goes inside the element, what has a name becomes an attribute. In an indented
## block, tags do not need `html.` in front; `if`, `for` and `case` work as usual.
##
## Three words belong to Nim and need a capital letter there: `Div`, `For` and
## `Type` (the last one only in some places; `type = "text"` works).

import std/macros
import js, dom, events, aio

type
  HtmlMaker* = object
    ## The type of `html`.

const html* = HtmlMaker()
  ## Makes elements: `html.p("Hello")`, `html.img(src = "cat.jpg")`.

const knownTags = [
  "a", "abbr", "address", "article", "aside", "audio", "b", "blockquote", "br", "button", "canvas", "caption", "cite",
  "code", "col", "colgroup", "datalist", "dd", "del", "details", "dialog", "div", "dl", "dt", "em", "fieldset",
  "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "i", "iframe", "img",
  "input", "ins", "kbd", "label", "legend", "li", "main", "map", "mark", "menu", "meter", "nav", "ol", "optgroup",
  "option", "output", "p", "picture", "pre", "progress", "q", "s", "samp", "section", "select", "small", "source",
  "span", "strong", "sub", "summary", "sup", "table", "tbody", "td", "textarea", "tfoot", "th", "thead", "time", "tr",
  "track", "u", "ul", "video", "wbr",
  "svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "tspan", "defs"]

# ---- attributes ---------------------------------------------------------------------

proc attribute*(el: Element; name: string; value: string) =
  ## Set an attribute while an element is made. For the `html` macros.
  case name
  of "value": helpers.runArgs("setValue", toArg(el.js), toArg("value"), toArg(value))
  of "key": helpers.runArgs("setKey", toArg(el.js), toArg(value))
  of "innerhtml": el.innerHtml = value
  else: el.js.runArgs("setAttribute", toArg(name), toArg(value))
proc attribute*(el: Element; name: string; on: bool) =
  case name
  of "checked", "selected", "indeterminate", "muted":
    helpers.runArgs("setValue", toArg(el.js), toArg(name), toArg(on))
  elif name.len > 5 and name[0 .. 4] == "aria-": el.attribute(name, $on)
  elif on: el.attribute(name, "")
proc shown(x: string): string = x
proc shown(x: SomeInteger | bool | char | enum): string = $x
proc shown(x: SomeFloat): string =
  # An input should say 10, not 10.0.
  result = $x
  if result.len > 2 and result[^2 .. ^1] == ".0": result.setLen result.len - 2
proc attribute*(el: Element; name: string; value: SomeNumber | enum | char) = el.attribute(name, shown(value))
proc attribute*(el: Element; name: string; value: Html) = el.attribute(name, string(value))
proc attribute*(el: Element; name: string; value: JsValue) = el.js.setProp(name, value)
proc attribute*(el: Element; name: string; list: openArray[string]) =
  for x in list:
    if x.len > 0: el.classes.add x
proc attribute*[T](el: Element; name: string; rules: openArray[(string, T)]) =
  # style = {"color": "red"} or class = {"done": t.done}
  for (key, value) in rules:
    when T is bool:
      if value: el.classes.add key
    else: el.style[key] = $value

proc handler*(el: Element; kind: string; run: proc (event: Event; this: Element)) =
  helpers.runArgs("handle", toArg(el.js), toArg(kind), argOf(
    proc (e, el: JsValue) = run(Event(js: e), Element(js: el))))

proc checkedOrPlain*(el: Element): bool =
  ## A radio button only speaks for its group when it is the chosen one.
  el.js.getString("type") != "radio" or el.checked
proc readInto(x: var string; el: Element) = x = el.value
proc readInto(x: var SomeInteger; el: Element) = x = typeof(x)(el.number)
proc readInto(x: var SomeFloat; el: Element) = x = typeof(x)(el.number)
proc readInto(x: var bool; el: Element) = x = el.checked
proc readInto[T: enum](x: var T; el: Element) = x = toJs(el.value).to(T)

template model*(el: Element; variable: untyped) =
  ## Tie an input to a variable, in both directions. Used by `model = name`.
  bind shown, readInto, handler
  when typeof(variable) is bool:
    el.attribute("checked", variable)
    # "first": code in on_change already sees the new value.
    el.handler("change first", proc (event: Event; this: Element) = readInto(variable, this))
  else:
    helpers.runArgs("model", toArg(el.js), toArg(shown(variable)))
    el.handler("input first", proc (event: Event; this: Element) =
      if event.target.checkedOrPlain: readInto(variable, this))

template addNode*(parent: Element; x: untyped) =
  ## Put a value inside an element, or just run it when it has none.
  when typeof(x) is void: x
  else: put(parent, x)

# ---- building ------------------------------------------------------------------------------

proc attrName(n: NimNode): string {.compileTime.} =
  let raw = if n.kind == nnkAccQuoted: n[0].strVal else: n.strVal
  # on_click, onClick and onclick are one name; data_id and dataId are data-id.
  var plain = ""
  for c in raw:
    if c != '_': plain.add (if c in {'A'..'Z'}: chr(ord(c) + 32) else: c)
  if plain.len > 2 and plain[0 .. 1] == "on": return plain
  if plain == "htmlfor": return "for"
  if plain == "classes": return "class"
  if plain in ["viewbox"]: return "viewBox"
  let dashed = cssName(if raw[0] in {'A'..'Z'}: chr(ord(raw[0]) + 32) & raw[1 .. ^1] else: raw)
  for start in ["data-", "aria-", "stroke-", "fill-", "font-", "text-", "stop-", "accept-", "http-"]:
    if dashed.len > start.len and dashed[0 ..< start.len] == start: return dashed
  if '_' in raw: dashed else: plain

proc tagOf(n: NimNode): string {.compileTime.} =
  ## The tag a name stands for, or "".
  if n.kind in {nnkIdent, nnkSym}:
    for t in knownTags:
      if n.eqIdent(t) or n.strVal == "Div" and t == "div" or n.strVal == "Main" and t == "main": return t

proc children(body, parent: NimNode): NimNode {.compileTime.}

proc makeElement*(tag: string; args: seq[NimNode]): NimNode {.compileTime.} =
  let el = genSym(nskLet, "el")
  result = newStmtList(newLetStmt(el, newCall(bindSym"newElement", newLit(tag))))
  var inside = newStmtList()
  var last = newStmtList()              # a select's value needs its options first
  for a in args:
    if a.kind == nnkExprEqExpr:
      let name = attrName(a[0])
      var made: NimNode
      if name.len > 2 and name[0 .. 1] == "on":
        made = newCall(bindSym"handler", el, newLit(name[2 .. ^1]), handlerProc(a[1]))
        result.add made
      elif name == "model": last.add newCall(bindSym"model", el, a[1])
      else: result.add newCall(bindSym"attribute", el, newLit(name), a[1])
    elif a.kind == nnkStmtList: inside.add children(a, el)
    else: inside.add children(newStmtList(a), el)
  result.add inside
  result.add last
  result.add el
  result = newTree(nnkBlockStmt, newEmptyNode(), result)

proc children(body, parent: NimNode): NimNode {.compileTime.} =
  ## Statements that put what `body` describes into `parent`.
  proc branch(n: NimNode): NimNode = children(n, parent)
  case body.kind
  of nnkStmtList, nnkStmtListExpr:
    result = newStmtList()
    for n in body: result.add children(n, parent)
  of nnkIfStmt, nnkWhenStmt, nnkIfExpr:
    result = newTree(if body.kind == nnkWhenStmt: nnkWhenStmt else: nnkIfStmt)
    for b in body:
      if b.len == 2: result.add newTree(nnkElifBranch, b[0], branch(b[1]))
      else: result.add newTree(nnkElse, branch(b[0]))
  of nnkCaseStmt:
    result = newTree(nnkCaseStmt, body[0])
    for i in 1 ..< body.len:
      let b = body[i].copyNimTree
      b[^1] = branch(b[^1])
      result.add b
  of nnkForStmt, nnkWhileStmt, nnkBlockStmt:
    result = body.copyNimTree
    result[^1] = branch(body[^1])
  of nnkTryStmt:
    result = body.copyNimTree
    result[0] = branch(body[0])
    for i in 1 ..< result.len: result[i][^1] = branch(result[i][^1])
  of nnkLetSection, nnkVarSection, nnkConstSection, nnkTypeSection, nnkAsgn, nnkFastAsgn, nnkDiscardStmt, nnkCommentStmt,
     nnkProcDef, nnkFuncDef, nnkTemplateDef, nnkMacroDef, nnkIteratorDef, nnkPragma, nnkEmpty, nnkBreakStmt,
     nnkContinueStmt, nnkReturnStmt, nnkRaiseStmt, nnkMixinStmt, nnkBindStmt:
    result = body
  else:
    var tag = ""
    var args: seq[NimNode]
    if body.kind in {nnkCall, nnkCommand, nnkCallStrLit}:
      tag = tagOf(body[0])
      if tag.len == 0 and body[0].kind == nnkDotExpr and body[0][0].eqIdent("html"): tag = body[0][1].strVal
      for i in 1 ..< body.len: args.add body[i]
    else: tag = tagOf(body)
    if tag.len == 0: return newCall(bindSym"addNode", parent, body)
    let made = newCall(bindSym"addNode", parent, makeElement(tag, args))
    # A proc or variable of your own with a tag's name comes first.
    let name = if body.kind in {nnkCall, nnkCommand, nnkCallStrLit}: body[0] else: body
    if name.kind == nnkDotExpr: return made
    result = newTree(nnkWhenStmt,
      newTree(nnkElifBranch, newCall(ident"compiles", body), newCall(bindSym"addNode", parent, body)),
      newTree(nnkElse, made))
  result.copyLineInfo body

proc buildInto*(parent, body: NimNode): NimNode {.compileTime.} = children(body, parent)
  ## For other macros of the library.

{.push experimental: "dotOperators".}
macro `.()`*(maker: HtmlMaker; tag: untyped; args: varargs[untyped]): Element =
  ## `html.li("milk", class = "done")` makes an element. Any tag works, also
  ## `html.div` and tags of your own: `html.my_widget()` is `<my-widget>`.
  var list: seq[NimNode]
  for a in args: list.add a
  makeElement(cssName(tag.strVal), list)
{.pop.}

macro build*(parent: Element; body: untyped): untyped =
  ## Put the elements of a block into an element that is already there:
  ## `page["#menu"].build: (li "Tea"; li "Milk")`.
  let el = genSym(nskLet, "parent")
  newStmtList(newLetStmt(el, parent), children(body, el))
