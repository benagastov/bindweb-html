## Reacting to people: clicks, keys, typing, forms, timers.
##
## ```nim
## import bindweb
##
## onClick "#save":
##   echo "saved"
##
## onKey "Escape":
##   page["#dialog"].hide
##
## whenever "resize", window:
##   echo "the window has a new size"
##
## every 1.0:
##   page["#clock"].text = $window.Date.new().toLocaleTimeString()
## ```
##
## Inside the block, `event` is what happened and `this` is the element it
## happened to. A selector also covers elements that are added later.

import std/macros
import js, dom, aio

type
  Event* = object
    ## What happened. `js` is the browser's own event object, with everything
    ## this module does not name: `event.js.touches`.
    js*: JsValue

  Listener* = object
    ## A running handler, see `whenever`. `stop` ends it.
    off: JsValue

  Timer* = object
    ## A running timer, see `every`. `stop` ends it.
    id: int32
    kind: int8

# ---- the event -------------------------------------------------------------------

proc name*(e: Event): string = e.js.getString("type")
  ## The kind of event: "click", "input", ...
proc target*(e: Event): Element = element e.js.getProp("target")
  ## The innermost element the event came from. `this` is the element you
  ## asked for.
proc value*(e: Event): string = e.js.getProp("target").getString("value")
  ## What is now in the input the event came from.
proc key*(e: Event): string = e.js.getString("key")
  ## The key: "a", "Enter", "Escape", "ArrowLeft", ...
proc x*(e: Event): float = e.js.getFloat("clientX")
  ## Horizontal position in the window, in pixels.
proc y*(e: Event): float = e.js.getFloat("clientY")
  ## Vertical position in the window, in pixels.
proc offsetX*(e: Event): float = e.js.getFloat("offsetX")
  ## Horizontal position inside the element.
proc offsetY*(e: Event): float = e.js.getFloat("offsetY")
  ## Vertical position inside the element.
proc button*(e: Event): int = int(e.js.getFloat("button"))
  ## The mouse button: 0 left, 1 middle, 2 right.
proc ctrl*(e: Event): bool = e.js.getBool("ctrlKey")
proc shift*(e: Event): bool = e.js.getBool("shiftKey")
proc alt*(e: Event): bool = e.js.getBool("altKey")
proc meta*(e: Event): bool = e.js.getBool("metaKey")
  ## The Command key on a Mac, the Windows key elsewhere.
proc detail*(e: Event): JsValue = e.js.getProp("detail")
  ## What `emit` sent along.
proc preventDefault*(e: Event) = e.js.runArgs("preventDefault")
  ## Do not do what the browser usually does: send the form, follow the link.
proc stopPropagation*(e: Event) = e.js.runArgs("stopPropagation")
  ## Do not tell the elements around this one.

# ---- handlers ----------------------------------------------------------------------

proc settle*(f: FutureBase) = discard
  ## An async handler's future: its errors show themselves.

template callHandler*(h: untyped; e: Event; el: Element): untyped =
  ## Call a handler with as much as it wants to know. For the macros below.
  when compiles(h(e, el)):
    when typeof(h(e, el)) is void: h(e, el) else: discard h(e, el)
  elif compiles(h(e)):
    when typeof(h(e)) is void: h(e) else: discard h(e)
  elif compiles(h()):
    when typeof(h()) is void: h() else: discard h()
  else: h(e)

proc listen*(kind: string; target: JsValue; run: proc (event: Event; this: Element);
             options: JsValue): Listener {.discardable.} =
  ## The plain form behind `whenever`.
  Listener(off: helpers.callArgs("listen", toArg(target), toArg(kind), argOf(
    proc (e, el: JsValue) = run(Event(js: e), Element(js: el))), toArg(options)))

proc stop*(l: Listener) =
  ## End a handler: `let l = onClick("#a", save)`, later `l.stop()`.
  if not l.off.isNone: discard l.off.callArgs("")

proc noOptions*(): JsValue = undefined
proc wholePage*(): JsValue = document
proc targetOf*(selector: string): JsValue = toJs(selector)
proc targetOf*(el: Element): JsValue = el.js
proc targetOf*(v: JsValue): JsValue = v
proc targetOf*(p: Page): JsValue = document
proc targetOf*(list: seq[Element]): JsValue = toJs(list)

proc handlerProc*(body: NimNode): NimNode {.compileTime.} =
  ## `proc (event: Event; this: Element) = body`, async when the body waits.
  # A name, a.name or a proc is a handler to call; anything else is code to run.
  var work = body
  while work.kind in {nnkStmtList, nnkPar, nnkStmtListExpr} and work.len == 1: work = work[0]
  let event = ident"event"
  let this = ident"this"
  if work.kind in {nnkIdent, nnkSym, nnkDotExpr, nnkLambda, nnkDo, nnkProcDef, nnkAccQuoted}:
    work = newCall(bindSym"callHandler", work, event, this)
  elif usesAwait(body): work = newCall(bindSym"settle", newTree(nnkStmtListExpr, asyncBody(body, ident"void")))
  else: work = body
  result = newProc(
    params = [newEmptyNode(), newIdentDefs(event, bindSym"Event"), newIdentDefs(this, bindSym"Element")],
    body = newStmtList(newTree(nnkPragma, newTree(nnkExprColonExpr, ident"used", newLit(true))), work),
    procType = nnkLambda)
  result.body = newStmtList(
    newTree(nnkDiscardStmt, newTree(nnkTupleConstr, event, this)), work)

proc connect(kind: NimNode; args: NimNode; first = newStmtList()): NimNode {.compileTime.} =
  var plain: seq[NimNode]
  var options = newTree(nnkTupleConstr)
  for a in args:
    if a.kind == nnkExprEqExpr: options.add newTree(nnkExprColonExpr, a[0], a[1])
    else: plain.add a
  if plain.len == 0: error("this needs something to do: write a block of code after it, or the name of a proc", kind)
  let body = plain[^1]
  let target = if plain.len > 1: newCall(bindSym"targetOf", plain[0]) else: newCall(bindSym"wholePage")
  let opts = if options.len > 0: newCall(bindSym"toJs", options) else: newCall(bindSym"noOptions")
  let isProc = body.kind in {nnkProcDef, nnkFuncDef}
  let run = handlerProc(if isProc: body.name else: body)
  if first.len > 0: run.body = newStmtList(first, run.body)
  result = newCall(bindSym"listen", kind, target, run, opts)
  if isProc: result = newStmtList(body, result)

macro whenever*(kind: string; args: varargs[untyped]): untyped =
  ## Run code when something happens. Works for every event a browser has, and
  ## for your own (see `emit`).
  ##
  ## ```nim
  ## whenever "dblclick", "#photo": zoom()       # an element, by selector
  ## whenever "scroll", panel: update()          # an element you have
  ## whenever "resize", window: draw()           # the window
  ## whenever "pointerdown": start()             # anywhere on the page
  ## whenever("pointerup", "#photo", stop)       # a proc as the handler
  ## whenever "click", "#go", once = true: go()  # only the first time
  ## ```
  ##
  ## Options: `once`, `capture`, `passive` (as in JavaScript) and `wait`, the
  ## seconds of silence before the code runs: with `wait = 0.3` a handler for
  ## "input" runs when someone stops typing.
  ##
  ## As a pragma it connects a proc:
  ## `proc zoom() {.whenever("dblclick", "#photo").} = ...`.
  connect(kind, args)

macro onClick*(args: varargs[untyped]): untyped = connect(newLit("click"), args)
  ## Run code when an element is clicked or tapped: `onClick "#save": save()`.
  ## As a pragma: `proc save() {.onClick: "#save".} = ...`. Takes the same
  ## options as `whenever`.
macro onInput*(args: varargs[untyped]): untyped = connect(newLit("input"), args)
  ## Run code each time the text in an input changes:
  ## `onInput "#name": echo event.value`.
macro onChange*(args: varargs[untyped]): untyped = connect(newLit("change"), args)
  ## Run code when a value is chosen or finished: a select, a checkbox, a text
  ## field that is left.
macro onSubmit*(args: varargs[untyped]): untyped =
  ## Run code when a form is sent. The browser does not reload the page: the
  ## code is all that happens.
  connect(newLit("submit"), args, newStmtList(newCall(bindSym"preventDefault", ident"event")))

proc isKey*(e: Event; wanted: string): bool =
  ## Whether this is that key: "Enter", "a", "ctrl+s", "shift+ArrowUp". With
  ## "ctrl+" the Command key of a Mac counts too.
  helpers.boolArgs("isKey", toArg(e.js), toArg(wanted))

macro onKey*(key: string; args: varargs[untyped]): untyped =
  ## Run code when a key goes down: `onKey "Enter", "#new": add()`, or anywhere:
  ## `onKey "ctrl+s": save()`. A combination with ctrl does not do what the
  ## browser would do with it.
  let event = ident"event"
  let isKey = bindSym"isKey"
  connect(newLit("keydown"), args, newStmtList(quote do:
    if not `isKey`(`event`, `key`): return))

proc emit*(name: string) = helpers.runArgs("emit", toArg(name), toArg(undefined))
proc emit*[T](name: string; detail: T) =
  ## Send an event of your own through the page. `whenever "saved": ...` receives
  ## it, with `detail` in `event.detail`.
  helpers.runArgs("emit", toArg(name), argOf(detail))

# ---- timers ----------------------------------------------------------------------------

proc startTimer*(seconds: float; again: bool; run: proc ()): Timer {.discardable.} =
  ## The plain form behind `every` and `after`.
  let f = argOf(run)
  Timer(kind: int8(again), id: int32(window.floatArgs(if again: "setInterval" else: "setTimeout", f, toArg(seconds * 1000))))
proc startFrames*(run: proc (dt: float)): Timer {.discardable.} =
  Timer(kind: 2, id: int32(helpers.floatArgs("frames", argOf(run))))

proc stop*(t: Timer) =
  ## End a timer: `let t = every(1.0, tick)`, later `t.stop()`.
  case t.kind
  of 0: window.runArgs("clearTimeout", toArg(t.id))
  of 1: window.runArgs("clearInterval", toArg(t.id))
  else: helpers.runArgs("stopFrames", toArg(t.id))

proc timerProc(body: NimNode): NimNode {.compileTime.} =
  var work = body
  if work.kind == nnkStmtList and work.len == 1: work = work[0]
  if work.kind in {nnkIdent, nnkSym, nnkDotExpr}: work = newCall(work)
  elif usesAwait(body): work = newCall(bindSym"settle", newTree(nnkStmtListExpr, asyncBody(body, ident"void")))
  else: work = body
  newProc(body = work, procType = nnkLambda)

macro every*(seconds: SomeNumber; body: untyped): untyped =
  ## Run code again and again: `every 0.5: blink()`.
  newCall(bindSym"startTimer", newCall(ident"float", seconds), newLit(true), timerProc(body))
macro after*(seconds: SomeNumber; body: untyped): untyped =
  ## Run code once, later: `after 3: message.hide`.
  newCall(bindSym"startTimer", newCall(ident"float", seconds), newLit(false), timerProc(body))
macro eachFrame*(body: untyped): untyped =
  ## Run code each time the screen is drawn, about 60 times a second. `dt` is the
  ## time since the last frame in seconds: `x += speed * dt`.
  let dt = ident"dt"
  let work = newProc(params = [newEmptyNode(), newIdentDefs(dt, ident"float")],
    body = newStmtList(newTree(nnkDiscardStmt, dt), body), procType = nnkLambda)
  newCall(bindSym"startFrames", work)
