## Waiting without freezing the page: `async` and `await`.
##
## ```nim
## import bindweb
##
## proc load() {.async.} =
##   page["#state"].text = "loading..."
##   await sleep(1)
##   let answer = await fetch("data.json").text()
##   page["#state"].text = answer
##
## load()
## ```
##
## While the program waits, the page stays alive: people can click and type, and
## other code runs. `await` works inside an `async` proc, inside an `async:`
## block, and in the blocks of `onClick`, `whenever`, `every` and `after`.

import std/macros
import js, loop

type
  FutureBase* = ref object of RootObj
    ## A future without its value.
    finished*: bool
      ## Whether there is an answer (or an error).
    error*: ref Exception
      ## What went wrong, or nil.
    waiting: seq[proc ()]
    seen: bool

  Future*[T] = ref object of FutureBase
    ## An answer of type `T` that comes later. Get it with `await`.
    value*: T

  Task = ref object
    code: iterator (): FutureBase {.closure.}
    answer: FutureBase

proc newFuture*[T](): Future[T] = Future[T]()
  ## An open future: answer it with `complete` or `fail`.

proc finish(f: FutureBase) =
  f.finished = true
  var list: seq[proc ()]
  swap(list, f.waiting)
  for w in list: callSoon(w)

proc complete*[T](f: Future[T]; value: T) =
  ## Give the answer. Everyone who awaits it goes on.
  if not f.finished:
    f.value = value
    finish(f)
proc complete*(f: Future[void]) =
  if not f.finished: finish(f)

proc fail*(f: FutureBase; e: ref Exception) =
  ## Answer with an error: `await` raises it. An error that nobody waits for is
  ## shown on the page, so it cannot get lost.
  if f.finished: return
  f.error = e
  finish(f)
  callSoon(proc () =
    if not f.seen: report(errorText(f.error)))

proc onFinish*(f: FutureBase; run: proc ()) =
  ## Run something when the answer (or the error) is there.
  f.seen = true
  if f.finished: callSoon(run) else: f.waiting.add run

proc read*[T](f: Future[T]): T =
  ## The value of a finished future; raises its error.
  f.seen = true
  if not f.error.isNil: raise f.error
  when T isnot void: f.value

# ---- running async procs ---------------------------------------------------------

proc step(t: Task) =
  try:
    while true:
      let f = t.code()
      if finished(t.code):
        finish(t.answer)
        break
      if f.isNil or f.finished: continue
      f.seen = true
      f.waiting.add proc () = step(t)
      break
  except Exception as e:
    fail(t.answer, e)

proc start*(code: iterator (): FutureBase {.closure.}; answer: FutureBase) =
  ## For the `async` macro.
  step(Task(code: code, answer: answer))

proc toFuture*(promise: JsValue): Future[JsValue] =
  ## A JavaScript promise as a future. `await` does this by itself.
  let f = newFuture[JsValue]()
  promise.onSettled(proc (ok: bool; value: JsValue) =
    if ok: f.complete(value)
    else:
      let e = newException(JsError, $value)
      e.value = value
      f.fail(e))
  f

template canYield*(): untyped = yield FutureBase(nil)
  ## For `await`: this only compiles inside async code.

template await*[T](f: Future[T]): untyped =
  ## Wait for the answer. The page goes on meanwhile.
  when compiles(canYield()):
    let pending = f
    if not pending.finished: yield FutureBase(pending)
    read(pending)
  else:
    {.error: "await only works in async code: put {.async.} on the proc, or write `async:` in front of the block".}

template await*(promise: JsValue): untyped = await(toFuture(promise))
  ## Wait for a JavaScript promise: `let camera = await devices.getUserMedia(...)`.

template awaitOnly*[T](f: Future[T]) =
  ## `await` on a line of its own: nobody needs the answer. For the async macro.
  when T is void: await f
  else: discard await f
template awaitOnly*(promise: JsValue) = discard await toFuture(promise)

proc usesAwait*(n: NimNode): bool {.compileTime.} =
  ## Whether code waits for something itself (not in a proc inside it).
  if n.kind in {nnkProcDef, nnkFuncDef, nnkLambda, nnkIteratorDef, nnkMacroDef, nnkTemplateDef}: return false
  if n.kind in {nnkIdent, nnkSym} and n.eqIdent("await"): return true
  for c in n:
    if usesAwait(c): return true

proc prepare(n, answer: NimNode; hasValue, used: bool): NimNode {.compileTime.} =
  ## `return x` stores x and ends the code; `await x` on a line of its own only
  ## waits. `used`: something needs the value of this code.
  result = n
  template each(needed: bool) =
    for i in 0 ..< n.len: result[i] = prepare(n[i], answer, hasValue, needed)
  case n.kind
  of nnkReturnStmt:
    result = newStmtList()
    if n[0].kind != nnkEmpty:
      let value = prepare(n[0], answer, hasValue, true)
      result.add (if hasValue: newAssignment(newDotExpr(answer, ident"value"), value) else: value)
    let leave = newTree(nnkReturnStmt, newEmptyNode())
    leave.copyLineInfo n
    result.add leave
  of nnkProcDef, nnkFuncDef, nnkLambda, nnkIteratorDef, nnkMacroDef, nnkTemplateDef, nnkDo: discard
  of nnkStmtList:
    for i in 0 ..< n.len:
      let needed = used and i == n.len - 1
      result[i] = prepare(n[i], answer, hasValue, needed)
      if n[i].kind in {nnkCommand, nnkCall} and n[i].len == 2 and n[i][0].eqIdent("await") and not needed:
        result[i][0] = bindSym("awaitOnly", brOpen)
  of nnkIfStmt, nnkIfExpr, nnkWhenStmt, nnkCaseStmt, nnkTryStmt, nnkBlockStmt, nnkBlockExpr, nnkElse, nnkElseExpr, nnkFinally, nnkDefer, nnkPragmaBlock:
    each(used)
  of nnkElifBranch, nnkElifExpr, nnkOfBranch, nnkExceptBranch:
    for i in 0 ..< n.len: result[i] = prepare(n[i], answer, hasValue, used or i < n.len - 1)
  of nnkForStmt, nnkWhileStmt:
    for i in 0 ..< n.len: result[i] = prepare(n[i], answer, hasValue, i < n.len - 1)
  else: each(true)

proc asyncBody*(body, valueType: NimNode): NimNode {.compileTime.} =
  ## Statements that run `body` and give back a future.
  let answer = genSym(nskLet, "answer")
  let code = genSym(nskIterator, "code")
  let hasValue = not valueType.eqIdent("void")
  let inner = prepare(if body.kind == nnkStmtList: body else: newStmtList(body), answer, hasValue, hasValue)
  let base = bindSym"FutureBase"
  let newFutureSym = bindSym"newFuture"
  let startSym = bindSym"start"
  var work: NimNode
  if hasValue:
    # The last expression is the value, unless the code sets `result` itself.
    let resultName = ident"result"
    work = quote do:
      template `resultName`(): untyped {.used.} = `answer`.value
      template setValue(x: typed) {.used.} =
        when typeof(x) is void: x
        else: `answer`.value = x
      setValue((block: `inner`))
  else:
    work = quote do:
      block: `inner`
  result = quote do:
    let `answer` = `newFutureSym`[`valueType`]()
    iterator `code`(): `base` {.closure.} =
      `work`
    `startSym`(`code`, `answer`)
    `answer`

macro async*(code: untyped): untyped =
  ## Let a proc wait. Write it after the proc's head: `proc load() {.async.} =`.
  ## The proc then gives back a `Future`, which you `await` or simply leave.
  ## `async:` in front of a block runs that block right away.
  if code.kind notin {nnkProcDef, nnkFuncDef, nnkLambda, nnkDo, nnkMethodDef}:
    let body = if code.kind == nnkStmtList: code else: newStmtList(code)
    let work = asyncBody(body, ident"void")
    return quote do:
      discard (proc (): Future[void] = `work`)()
  if code.body.kind == nnkEmpty: return code
  result = code
  var valueType = code.params[0]
  if valueType.kind == nnkEmpty: valueType = ident"void"
  elif valueType.kind == nnkBracketExpr and valueType[0].eqIdent("Future"): valueType = valueType[1]
  result.params[0] = newTree(nnkBracketExpr, bindSym"Future", valueType)
  let about = if code.body.kind == nnkStmtList and code.body[0].kind == nnkCommentStmt: code.body[0] else: newEmptyNode()
  result.body = newStmtList(about, asyncBody(code.body, valueType))      # the comment stays where `nim doc` finds it
  if code.kind in {nnkProcDef, nnkFuncDef, nnkMethodDef}:
    if valueType.eqIdent("void"): result.addPragma ident"discardable"

proc jsImport*(url: string): Future[JsValue] =
  ## Load a JavaScript module while the program runs:
  ## `let confetti = await jsImport("https://esm.run/canvas-confetti")`.
  toFuture(scriptContext.callArgs("load", toArg(url)))

# ---- tools -----------------------------------------------------------------------------

proc sleep*(seconds: float): Future[void] =
  ## Wait for some seconds: `await sleep(0.5)`.
  let f = newFuture[void]()
  window.runArgs("setTimeout", argOf(proc () = f.complete()), toArg(seconds * 1000))
  f
proc sleep*(seconds: int): Future[void] = sleep(float(seconds))

proc nextFrame*(): Future[void] =
  ## Wait until the browser is about to draw again.
  let f = newFuture[void]()
  window.runArgs("requestAnimationFrame", argOf(proc () = f.complete()))
  f

proc gather*[T](list: seq[Future[T]]): Future[seq[T]] =
  ## Wait for several futures at once: `let (all) = await gather(jobs)`. The
  ## answers come in the order of the list.
  let all = newFuture[seq[T]]()
  var left = list.len
  if left == 0: all.complete(@[])
  for f in list:
    let one = f
    one.onFinish(proc () =
      if not one.error.isNil: all.fail(one.error)
      else:
        dec left
        if left == 0:
          var values: seq[T]
          for x in list: values.add x.value
          all.complete(values))
  all

proc gather*(list: seq[Future[void]]): Future[void] =
  let all = newFuture[void]()
  var left = list.len
  if left == 0: all.complete()
  for f in list:
    let one = f
    one.onFinish(proc () =
      if not one.error.isNil: all.fail(one.error)
      else:
        dec left
        if left == 0: all.complete())
  all

proc toJs*[T](f: Future[T]): JsValue =
  ## A future as a JavaScript promise.
  let parts = window.getProp("Promise").callArgs("withResolvers")
  f.onFinish(proc () =
    if not f.error.isNil: parts.runArgs("reject", toArg(f.error.msg))
    else:
      when T is void: parts.runArgs("resolve")
      else: parts.runArgs("resolve", argOf(f.value)))
  parts.getProp("promise")
