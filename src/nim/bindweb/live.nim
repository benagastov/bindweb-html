## Views that keep themselves up to date.
##
## ```nim
## import bindweb
##
## var count = 0
##
## ui "#app":
##   h2 "You clicked ", count, " times"
##   button("Click me", on_click = count += 1)
## ```
##
## The block describes what the page should look like *now*, with ordinary
## variables. BindWeb runs it again after every event, timer and answer from a
## server, compares the result with the page and changes only what is different.
## Text that someone is typing, the focus and the scroll position stay.
##
## The same works directly in HTML, with `nim-app`, `{{ count }}` and
## `nim-click`. Both use this module.

import std/macros
import js, dom, events, tags, loop

proc draw(place: Element; code: proc (parent: Element)): proc () =
  result = proc () =
    let now = element helpers.callArgs("fragment")
    code(now)
    helpers.runArgs("morph", toArg(place.js), toArg(now.js))

proc mount*(place: Element; code: proc (parent: Element)) =
  ## The plain form behind `ui`: `code` puts elements into `parent`.
  let again = draw(place, code)
  again()
  everyTurn(again)

proc placeOf*(selector: string): Element = page[selector]
proc placeOf*(el: Element): Element = el
proc scriptPlace*(): Element = element scriptContext.callArgs("place")
  ## Where the running script shows things: at its own position in the page, or
  ## in the element its `target` attribute names.

macro ui*(args: varargs[untyped]): untyped =
  ## A live view. `ui "#app": ...` fills an element that is on the page;
  ## `ui: ...` appears where the script is. See the module's text above and
  ## `html` for what can be in the block.
  if args.len == 0 or args.len > 2: error("ui needs a block: ui \"#app\": ...")
  let place = if args.len == 2: newCall(bindSym"placeOf", args[0]) else: newCall(bindSym"scriptPlace")
  let parent = genSym(nskParam, "parent")
  newCall(bindSym"mount", place, newProc(
    params = [newEmptyNode(), newIdentDefs(parent, bindSym"Element")],
    body = newStmtList(newTree(nnkDiscardStmt, parent), buildInto(parent, args[^1])), procType = nnkLambda))

proc refresh*() =
  ## Update the live views now. Only needed when JavaScript code of your own
  ## changed something behind BindWeb's back.
  bw_refresh()

# ---- names in HTML attributes -----------------------------------------------------------

proc connectHandler*(id: int; run: proc (event: Event; this: Element)) =
  scriptContext.runArgs("handler", toArg(int32(id)), argOf(
    proc (e, el: JsValue) = run(Event(js: e), Element(js: el))))

macro bwHandler*(id: int; code: untyped): untyped =
  ## The code of a `nim-click="..."` attribute. The page loader writes this and
  ## everything below; see src/js/templates.js.
  newCall(bindSym"connectHandler", id, handlerProc(code))

proc bwApp*(id: int; code: proc (parent: Element)) =
  mount(element scriptContext.callArgs("app", toArg(int32(id))), code)
proc bwText*(parent: Element; text: string) = parent.js.runArgs("append", toArg(text))
proc bwStatic*(parent: Element; code: string) = helpers.runArgs("addStatic", toArg(parent.js), toArg(code))
proc bwElement*(parent: Element; tag: string; attributes: varargs[string]): Element =
  result = newElement(tag)
  for i in countup(0, attributes.len - 2, 2): result.attribute(attributes[i], attributes[i + 1])
  parent.js.runArgs("append", toArg(result.js))
proc bwClass*(el: Element; name: string; on: bool) = (if on: el.classes.add name)
proc bwClasses*(el: Element; names: string) =
  var name = ""
  for c in names & " ":
    if c != ' ': name.add c
    elif name.len > 0: (el.classes.add name; name = "")
proc bwClasses*(el: Element; names: openArray[string]) = (for n in names: el.bwClasses(n))
proc bwStyle*(el: Element; name, value: string) = el.style[name] = value

macro bwOn*(el: Element; kind: string; code: untyped): untyped =
  newCall(bindSym"handler", el, kind, handlerProc(code))
template bwModel*(el: Element; variable: untyped) = model(el, variable)

export dom.Element, dom.Html, dom.element, tags.addNode, tags.attribute
