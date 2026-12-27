## `display`: put any value on the page, in its best form.
##
## ```nim
## import bindweb
##
## display "Hello"
## display 42
## display @[(name: "Ada", born: 1815), (name: "Alan", born: 1912)]   # a table
## display Html("<b>bold</b>")
## display html.button("A real button"), target = "#place"
## ```
##
## `echo` writes to the terminal or the browser's console; `display` writes to
## the page. `ask` reads a line from the visitor:
##
## ```nim
## let name = await ask("Your name? ")
## echo "Hello ", name
## ```

import std/macros
import js, aio, dom, live

proc cell[T](x: T): JsValue =
  when compiles(nodeOf(x)) and T isnot (seq or array): nodeOf(x)
  else: nodeOf($x)

proc row(kind: string; parent: Element): Element =
  result = newElement(kind)
  parent.add result

proc fieldTable[T](x: T): Element =
  result = newElement("table")
  result.classes = "bw-table"
  for name, value in fieldPairs(x):
    let r = row("tr", result)
    r.add newElement("th")
    r["th"].text = name
    let td = newElement("td")
    td.add cell(value)
    r.add td

proc rowsTable[T](list: openArray[T]): Element =
  result = newElement("table")
  result.classes = "bw-table"
  if list.len == 0: return
  let head = row("tr", result)
  for name, _ in fieldPairs(list[0]):
    let th = newElement("th")
    th.text = name
    head.add th
  for x in list:
    let r = row("tr", result)
    for _, value in fieldPairs(x):
      let td = newElement("td")
      td.add cell(value)
      r.add td

proc picture*[T](x: T): JsValue =
  ## What `display` shows for a value. Give your own type a `proc toHtml(x:
  ## MyType): Html` (or one that gives an `Element`) and it is used here.
  mixin toHtml, pairs
  when compiles(toHtml(x)): nodeOf(toHtml(x))
  elif T is Element or T is Html or T is string: nodeOf(x)
  elif T is JsValue: (if helpers.boolArgs("isNode", toArg(x)): nodeOf(x) else: nodeOf($x))
  elif T is ref: (if x.isNil: nodeOf("nil") else: picture(x[]))
  elif T is (seq or array):
    when typeof(x[0]) is (tuple or object) and typeof(x[0]) isnot (Element or JsValue): nodeOf(rowsTable(x))
    elif typeof(x[0]) is ref: (block:
      var plain: seq[typeof(x[0][])]
      for r in x: (if not r.isNil: plain.add r[])
      nodeOf(rowsTable(plain)))
    elif typeof(x[0]) is (Element or Html): nodeOf(x)
    else: nodeOf($x)
  elif compiles((for k, v in pairs(x): discard)) and compiles(len(x)):
    var table = newElement("table")
    table.classes = "bw-table"
    for k, v in pairs(x):
      let r = row("tr", table)
      r.add newElement("th")
      r["th"].text = $k
      let td = newElement("td")
      td.add cell(v)
      r.add td
    nodeOf(table)
  elif T is (tuple or object) and not compiles($x): nodeOf(fieldTable(x))
  elif T is tuple: nodeOf(fieldTable(x))
  else: nodeOf($x)

proc displayIn*(place: Element; values: openArray[JsValue]; append: bool) =
  if not append: place.clear
  let line = newElement("div")
  line.classes = "bw-shown"
  for x in values: line.put x
  place.put line

macro display*(args: varargs[untyped]): untyped =
  ## Show one or more values on the page, together in one line.
  ##
  ## Without `target` they appear where the script is. `append = false` replaces
  ## what was there before.
  var place = newCall(bindSym"scriptPlace")
  var append: NimNode = newLit(true)
  var values: seq[NimNode]
  for a in args:
    if a.kind == nnkExprEqExpr:
      if a[0].eqIdent("target"): place = newCall(bindSym"placeOf", a[1])
      elif a[0].eqIdent("append"): append = a[1]
      else: error("display does not know '" & a[0].repr & "'. It takes target and append", a[0])
    else: values.add a
  var list = newTree(nnkBracket)
  for v in values: list.add newCall(bindSym"picture", v)
  if list.len == 0: error("display needs something to show: display \"Hello\"")
  let where = genSym(nskLet, "place")
  result = newTree(nnkBlockStmt, newEmptyNode(), newStmtList(newLetStmt(where, place), newCall(bindSym"displayIn", where, list, append)))

proc ask*(prompt = ""): Future[string] {.async.} =
  ## Ask for a line of text in the script's terminal and wait for it. The page
  ## goes on meanwhile, which it does not with Nim's `readLine(stdin)`: that one
  ## opens the browser's own question box.
  result = $(await scriptContext.callArgs("ask", toArg(prompt)))
