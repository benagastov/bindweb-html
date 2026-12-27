## JavaScript values in Nim.
##
## Everything a web page can do is a JavaScript object: `window`, `document`,
## the `console`, a canvas, a chart library. This module lets Nim use them with
## the same names and the same dots:
##
## ```nim
## import bindweb
##
## window.alert("Hello from Nim")
## let width = window.innerWidth.to(int)
## document.body.style.background = "gold"
## let today = window.Date.new()
## echo today.toLocaleDateString()
## ```
##
## A `JsValue <#JsValue>`_ is a safe reference: the JavaScript object stays
## alive as long as Nim holds one, and is let go when the last one is gone.
##
## Names after the dot are not checked by the compiler, they are looked up when
## the program runs, exactly like in JavaScript. A call that fails in
## JavaScript raises a `JsError <#JsError>`_ in Nim.

{.experimental: "dotOperators".}

import std/macros

type
  ArgKind = enum
    akUndefined, akNull, akBool, akInt, akFloat, akString, akHandle, akFunction,
    akBytes, akError

  JsArg* {.bycopy.} = object
    ## One value on its way to JavaScript. Made by the library, not by you.
    kind: int32
    a: int32
    n: float64

  JsValue* = object
    ## Any JavaScript value: an object, a function, a number, `undefined`...
    h: int32

  JsArgs* = object
    ## What JavaScript passed to a Nim function: `args[0]`, `args.len`.
    list: int32
    len*: int

  JsKind* = enum
    ## What a `JsValue` is, see `kind <#kind,JsValue>`_.
    jsUndefined, jsNull, jsBool, jsNumber, jsString, jsObject, jsFunction, jsArray

  JsError* = object of CatchableError
    ## A JavaScript error, raised in Nim. `value` is the error object itself.
    value*: JsValue

  Handler* = proc (args: JsArgs): JsValue {.closure.}
    ## The form in which the library keeps Nim functions that JavaScript calls.

  Bytes* = distinct string
    ## Raw bytes. Passed to JavaScript as a `Uint8Array` instead of a string.

const
  wantNothing = 0'i32
  wantBool = 2'i32
  wantNumber = 4'i32
  wantString = 5'i32
  wantHandle = 6'i32
  wantBytes = 8'i32

when defined(wasm):
  proc bw_drop(h: int32) {.importc.}
  proc bw_dup(h: int32): int32 {.importc.}
  proc bw_get(o: int32; name: pointer; n: int32; ret: ptr JsArg; want: int32) {.importc.}
  proc bw_set(o: int32; name: pointer; n: int32; val, ret: ptr JsArg) {.importc.}
  proc bw_invoke(o: int32; name: pointer; n: int32; args: pointer; argc: int32;
                 ret: ptr JsArg; want: int32) {.importc.}
  proc bw_convert(o: int32; ret: ptr JsArg; want: int32) {.importc.}
  proc bw_make(arg: ptr JsArg): int32 {.importc.}
  proc bw_take(dest: pointer) {.importc.}
  proc bw_type(h: int32): int32 {.importc.}
  proc bw_same(a, b: int32): int32 {.importc.}
  proc bw_then(h, id: int32) {.importc.}
  proc bw_report(kind: int32; p: pointer; n: int32) {.importc.}
else:
  # On a desktop there is no page: programs compile (so editors, `nim check`
  # and `nim doc` work), but touching a JavaScript value stops them.
  proc noPage() {.noinline, noreturn.} =
    raise newException(CatchableError, "this program needs a web page: run it with BindWeb")
  proc bw_drop(h: int32) = discard
  proc bw_dup(h: int32): int32 = h
  proc bw_get(o: int32; name: pointer; n: int32; ret: ptr JsArg; want: int32) = noPage()
  proc bw_set(o: int32; name: pointer; n: int32; val, ret: ptr JsArg) = noPage()
  proc bw_invoke(o: int32; name: pointer; n: int32; args: pointer; argc: int32;
                 ret: ptr JsArg; want: int32) = noPage()
  proc bw_convert(o: int32; ret: ptr JsArg; want: int32) = noPage()
  proc bw_make(arg: ptr JsArg): int32 = noPage()
  proc bw_take(dest: pointer) = discard
  proc bw_type(h: int32): int32 = 0
  proc bw_same(a, b: int32): int32 = int32(a == b)
  proc bw_then(h, id: int32) = noPage()
  proc bw_report(kind: int32; p: pointer; n: int32) = discard

# ---- ownership ----------------------------------------------------------------
# Handles below 8 are fixed (undefined, null, true, false, window, ...).

proc `=destroy`*(v: JsValue) {.raises: [].} =
  if v.h >= 8: bw_drop(v.h)

proc `=wasMoved`*(v: var JsValue) {.raises: [].} =
  v.h = 0

proc `=copy`*(a: var JsValue; b: JsValue) {.raises: [].} =
  if a.h != b.h:
    `=destroy`(a)
    `=wasMoved`(a)
    a.h = if b.h >= 8: bw_dup(b.h) else: b.h

proc `=dup`*(b: JsValue): JsValue {.nodestroy, raises: [].} =
  JsValue(h: if b.h >= 8: bw_dup(b.h) else: b.h)

template undefined*: JsValue = JsValue(h: 0)
  ## JavaScript's `undefined`.
template null*: JsValue = JsValue(h: 1)
  ## JavaScript's `null`.
template window*: JsValue = JsValue(h: 4)
  ## The browser window, where every global JavaScript name lives.
template document*: JsValue = JsValue(h: 7)
  ## The page itself, as JavaScript sees it. See `page` for the Nim way.
template helpers*: JsValue = JsValue(h: 5)
  ## Functions of the BindWeb runtime. For the library's own modules.
template scriptContext*: JsValue = JsValue(h: 6)
  ## What the page says about the running scripts. For the library's own modules.

proc handle*(v: JsValue): int32 {.inline.} =
  ## The number under which JavaScript keeps this value.
  v.h

proc ownHandle*(h: int32): JsValue {.inline, nodestroy.} =
  ## Take over a handle that already counts as ours.
  JsValue(h: h)

# ---- results and errors ---------------------------------------------------------

proc takeString(r: JsArg): string =
  result = newString(int(r.n))
  if result.len > 0: bw_take(addr result[0])

proc raiseJs(r: JsArg) {.noinline, noreturn.} =
  let err = ownHandle(r.a)
  var msg: JsArg
  bw_convert(err.h, addr msg, wantString)
  let e = newException(JsError, if msg.kind == int32(akString): takeString(msg) else: "JavaScript error")
  e.value = err
  raise e

template check(r: JsArg) =
  if r.kind == int32(akError): raiseJs(r)

# ---- Nim values as arguments ------------------------------------------------------

proc register*(h: Handler): int32

proc toArg*(x: JsArg): JsArg {.inline.} = x
proc toArg*(x: JsValue): JsArg {.inline.} = JsArg(kind: int32(akHandle), a: x.h)
proc toArg*(x: bool): JsArg {.inline.} = JsArg(kind: int32(akBool), a: int32(x))
proc toArg*(x: SomeInteger): JsArg {.inline.} =
  when sizeof(x) < 8 and x isnot uint32 and x isnot uint:
    JsArg(kind: int32(akInt), a: int32(x))
  else:
    JsArg(kind: int32(akFloat), n: float64(x))
proc toArg*(x: SomeFloat): JsArg {.inline.} = JsArg(kind: int32(akFloat), n: float64(x))
proc toArg*(x: string): JsArg {.inline.} =
  JsArg(kind: int32(akString), a: (if x.len > 0: cast[int32](cast[int](unsafeAddr x[0])) else: 0), n: float64(x.len))
proc toArg*(x: Bytes): JsArg {.inline.} =
  JsArg(kind: int32(akBytes), a: (if string(x).len > 0: cast[int32](cast[int](unsafeAddr string(x)[0])) else: 0),
        n: float64(string(x).len))
proc toArg*(x: char): JsArg {.inline.} =
  JsArg(kind: int32(akString), a: cast[int32](cast[int](unsafeAddr x)), n: 1.0)
proc toArg*(x: typeof(nil)): JsArg {.inline.} = JsArg(kind: int32(akNull))
proc functionArg(h: Handler): JsArg = JsArg(kind: int32(akFunction), a: register(h))

proc toJs*(x: JsArg): JsValue = ownHandle(bw_make(unsafeAddr x))
  ## Any argument as a value of its own.

# ---- properties and calls ------------------------------------------------------------

template namePtr(s: string): pointer =
  (if s.len > 0: cast[pointer](unsafeAddr s[0]) else: cast[pointer](unsafeAddr s))

proc getProp*(o: JsValue; name: string): JsValue =
  ## The property `name`. `o.name` and `o["name"]` do the same.
  var r: JsArg
  bw_get(o.h, namePtr(name), int32(name.len), addr r, wantHandle)
  check r
  ownHandle(r.a)

proc getString*(o: JsValue; name: string): string =
  ## A property as a string, "" when it is missing.
  var r: JsArg
  bw_get(o.h, namePtr(name), int32(name.len), addr r, wantString)
  check r
  takeString(r)

proc getFloat*(o: JsValue; name: string): float =
  ## A property as a number, NaN when it is missing.
  var r: JsArg
  bw_get(o.h, namePtr(name), int32(name.len), addr r, wantNumber)
  check r
  r.n

proc getBool*(o: JsValue; name: string): bool =
  ## A property as true or false, the way JavaScript's `if` sees it.
  var r: JsArg
  bw_get(o.h, namePtr(name), int32(name.len), addr r, wantBool)
  check r
  r.a != 0

proc setArg*(o: JsValue; name: string; val: JsArg) =
  var v = val
  var r: JsArg
  bw_set(o.h, namePtr(name), int32(name.len), addr v, addr r)
  check r

proc invoke(o: JsValue; name: string; plain: int32; args: openArray[JsArg]; want: int32): JsArg =
  # name "" calls the value itself; plain = 1 then means `new`.
  let p = if args.len > 0: cast[pointer](unsafeAddr args[0]) else: nil
  if name.len > 0: bw_invoke(o.h, namePtr(name), int32(name.len), p, int32(args.len), addr result, want)
  else: bw_invoke(o.h, nil, plain, p, int32(args.len), addr result, want)
  check result

proc callArgs*(o: JsValue; name: string; args: varargs[JsArg]): JsValue {.discardable.} =
  let r = invoke(o, name, 0, args, wantHandle)
  ownHandle(r.a)
proc runArgs*(o: JsValue; name: string; args: varargs[JsArg]) =
  discard invoke(o, name, 0, args, wantNothing)
proc stringArgs*(o: JsValue; name: string; args: varargs[JsArg]): string =
  takeString(invoke(o, name, 0, args, wantString))
proc floatArgs*(o: JsValue; name: string; args: varargs[JsArg]): float =
  invoke(o, name, 0, args, wantNumber).n
proc boolArgs*(o: JsValue; name: string; args: varargs[JsArg]): bool =
  invoke(o, name, 0, args, wantBool).a != 0
proc newArgs*(o: JsValue; args: varargs[JsArg]): JsValue =
  let r = invoke(o, "", 1, args, wantHandle)
  ownHandle(r.a)

# ---- functions JavaScript can call ----------------------------------------------------------

proc to*[T](v: JsValue; t: typedesc[T]): T
  ## The value as a Nim type: `v.to(int)`, `v.to(string)`, `v.to(seq[float])`,
  ## `v.to(MyType)`. Objects and tuples are filled field by field. Raises
  ## `JsError` when a number is needed and there is none.
proc toJs*[T: tuple | object](x: T): JsValue
proc toJs*[T](xs: openArray[T]): JsValue
proc toJs*[T](x: ref T): JsValue
proc toJs*(x: JsValue): JsValue = x
proc toJs*(x: bool | SomeNumber | string | Bytes | char): JsValue = toJs(toArg(x))
  ## Convert a Nim value to a JavaScript value. Numbers, strings, booleans,
  ## sequences, tuples, objects, options, tables and procs all work. You rarely
  ## need to call it: arguments and assignments convert by themselves.
proc toJs*(x: cstring): JsValue = toJs(toArg($x))
proc toJs*(x: enum): JsValue = toJs(toArg($x))

var
  handlers: seq[Handler]
  freeSlots: seq[int32]

proc register(h: Handler): int32 =
  if freeSlots.len > 0:
    result = freeSlots.pop()
    handlers[result] = h
  else:
    result = int32(handlers.len)
    handlers.add h

proc `[]`*(a: JsArgs; i: int): JsValue =
  ## The argument at position `i`, `undefined` when there are fewer.
  var r: JsArg
  bw_get(a.list, nil, int32(i), addr r, wantHandle)
  check r
  ownHandle(r.a)

proc bw_free(id: int32) {.exportc, dynlib.} =
  if id >= 0 and id < handlers.len and not handlers[id].isNil:
    handlers[id] = nil
    freeSlots.add id

proc report*(message: string; kind = 2'i32) =
  ## Show an error in the page's error box (and the console).
  bw_report(kind, namePtr(message), int32(message.len))

proc errorText*(e: ref Exception): string =
  ## An exception with its stack trace, the way Nim prints it.
  result = getStackTrace(e)
  result.add "Error: unhandled exception: " & e.msg & " [" & $e.name & "]"

var depth = 0

{.push stackTrace: off.}
proc bw_call(id, args, n: int32): int32 {.exportc, dynlib.} =
  if id < 0 or id >= handlers.len: return 0
  let h = handlers[id]
  if h.isNil: return 0
  when compileOption("stackTrace"):
    # A stack trace starts with this call, not with where the page's start ended.
    if depth == 0: setFrame(nil)
  inc depth
  try:
    var r = h(JsArgs(list: args, len: int(n)))
    result = r.h
    `=wasMoved`(r)
  except Exception as e:
    report(errorText(e))
  dec depth
{.pop.}

# Closures of the usual shapes become a Handler. An argument arrives as the type
# the closure asks for.
template answer(call: untyped): JsValue =
  when typeof(call) is void:
    call
    undefined
  else: toJs(call)

proc jsFunction*(h: Handler): JsValue = toJs(functionArg(h))
  ## A JavaScript function that calls `h` with all its arguments.

macro procArg*(f: typed): JsArg =
  ## A Nim proc as an argument. Reads the proc's own signature, so any number
  ## and any types of parameters work, and a missing return value is fine.
  var signature = getTypeImpl(f)
  if signature.kind == nnkBracketExpr: signature = getTypeImpl(signature[1])
  let args = genSym(nskParam, "args")
  let call = newCall(f)
  var at = 0
  for i in 1 ..< signature[0].len:
    let group = signature[0][i]
    for _ in 0 ..< group.len - 2:
      call.add newCall(bindSym"to", newTree(nnkBracketExpr, args, newLit(at)),
                       newTree(nnkBracketExpr, bindSym"typedesc", group[^2]))
      inc at
  let answer = bindSym"answer"
  let functionArg = bindSym"functionArg"
  let argsType = bindSym"JsArgs"
  let valueType = bindSym"JsValue"
  # No {.closure.} here: a closure that captures nothing would be compiled with
  # an environment parameter and called without one, which WebAssembly refuses.
  result = quote do:
    `functionArg`(proc (`args`: `argsType`): `valueType` = `answer`(`call`))
proc toJs*(f: proc): JsValue = toJs(procArg(f))

# ---- Nim values as JavaScript values ----------------------------------------------------

proc newObject*(): JsValue = window.getProp("Object").newArgs()
  ## An empty JavaScript object, `{}`.
proc newArray*(): JsValue = window.getProp("Array").newArgs()
  ## An empty JavaScript array, `[]`.

template isPlain(T: typedesc): bool =
  T is JsArg or T is JsValue or T is bool or T is SomeNumber or T is string or
    T is Bytes or T is char or T is typeof(nil)

template argOf*(x: untyped): JsArg =
  ## A value as an argument, without a detour through JavaScript for the plain
  ## ones. The library's macros put this around what you pass.
  when isPlain(typeof(x)): toArg(x)
  elif (typeof(x) is proc): procArg(x)
  else: toArg(toJs(x))

proc setProp*[T](o: JsValue; name: string; x: T) =
  ## Set a property. `o.name = x` and `o["name"] = x` do the same.
  o.setArg(name, argOf(x))

proc toJs*[T](xs: openArray[T]): JsValue =
  result = newArray()
  for x in xs: result.runArgs("push", argOf(x))

proc toJs*[T: tuple | object](x: T): JsValue =
  mixin isSome, get, pairs, items
  when compiles(x.js) and compiles(toJs(x.js)):
    result = toJs(x.js)
  elif compiles(isSome(x)):                    # Option
    result = if isSome(x): toJs(get(x)) else: null
  elif compiles((for k, v in pairs(x): discard)):   # Table and friends
    result = newObject()
    for k, v in pairs(x): result.setProp($k, v)
  elif compiles((for v in items(x): discard)):      # HashSet and friends
    result = newArray()
    for v in items(x): result.runArgs("push", argOf(v))
  else:
    result = newObject()
    for k, v in fieldPairs(x): result.setProp(k, v)

proc toJs*[T](x: ref T): JsValue =
  if x.isNil: null else: toJs(x[])

# ---- JavaScript values as Nim values -----------------------------------------------------------

proc kind*(v: JsValue): JsKind =
  ## What this value is.
  JsKind(bw_type(v.h))
proc isUndefined*(v: JsValue): bool {.inline.} = v.h == 0
proc isNull*(v: JsValue): bool {.inline.} = v.h == 1
proc isNone*(v: JsValue): bool {.inline.} = v.h <= 1
  ## `undefined` or `null`: there is nothing here.
proc truthy*(v: JsValue): bool =
  ## Whether JavaScript's `if (v)` would be true.
  var r: JsArg
  bw_convert(v.h, addr r, wantBool)
  check r
  r.a != 0

proc `$`*(v: JsValue): string =
  ## The value as text. Objects and arrays are shown as JSON.
  if v.h == 0: return "undefined"
  if v.h == 1: return "null"
  var r: JsArg
  bw_convert(v.h, addr r, wantString)
  check r
  takeString(r)

proc `==`*(a, b: JsValue): bool =
  ## The same object, or equal numbers, strings and booleans (`===`).
  a.h == b.h or bw_same(a.h, b.h) != 0

proc number(v: JsValue): float =
  var r: JsArg
  bw_convert(v.h, addr r, wantNumber)
  check r
  if r.n != r.n and v.kind notin {jsNumber}:
    raise newException(JsError, "expected a number, but this value is " & (
      if v.isNone: $v else: "\"" & $v & "\""))
  r.n

proc bytes*(v: JsValue): string =
  ## The bytes of a `Uint8Array` or `ArrayBuffer`.
  var r: JsArg
  bw_convert(v.h, addr r, wantBytes)
  check r
  takeString(r)

proc len*(v: JsValue): int = int(v.getFloat("length"))
  ## How many entries an array (or a list of elements) has.

proc `[]`*(v: JsValue; i: int): JsValue =
  ## The entry at position `i`.
  var r: JsArg
  bw_get(v.h, nil, int32(i), addr r, wantHandle)
  check r
  ownHandle(r.a)
proc `[]`*(v: JsValue; name: string): JsValue = v.getProp(name)
proc `[]=`*[T](v: JsValue; name: string; x: T) = v.setProp(name, x)
proc `[]=`*[T](v: JsValue; i: int; x: T) =
  var a = argOf(x)
  var r: JsArg
  bw_set(v.h, nil, int32(i), addr a, addr r)
  check r

proc keys*(v: JsValue): seq[string] =
  ## The names of an object's own properties.
  let list = window.getProp("Object").callArgs("keys", toArg(v))
  for i in 0 ..< list.len: result.add $list[i]
proc contains*(v: JsValue; name: string): bool =
  ## `"name" in v`: whether the object has that property.
  helpers.boolArgs("has", toArg(v), toArg(name))

iterator items*(v: JsValue): JsValue =
  ## Every entry of an array, a list of elements, a `Set`, ...
  let list = if v.kind == jsArray: v else: window.getProp("Array").callArgs("from", toArg(v))
  for i in 0 ..< list.len: yield list[i]
iterator pairs*(v: JsValue): (string, JsValue) =
  ## Every property of an object, with its name.
  for k in v.keys: yield (k, v.getProp(k))

proc to*[T](v: JsValue; t: typedesc[T]): T =
  ## The value as a Nim type: `v.to(int)`, `v.to(string)`, `v.to(seq[float])`.
  ##
  ## Objects and tuples are filled field by field, so data from a server can go
  ## straight into your own types. Raises `JsError` when a number is needed and
  ## there is none.
  when T is JsValue: v
  elif T is string: (if v.isNone: "" else: $v)
  elif T is bool: v.truthy
  elif T is SomeInteger: T(number(v))
  elif T is SomeFloat: T(number(v))
  elif T is char: (let s = $v; if s.len > 0: s[0] else: '\0')
  elif T is Bytes: Bytes(v.bytes)
  elif T is enum:
    let s = $v
    for e in low(T) .. high(T):
      if $e == s: return e
    raise newException(JsError, "\"" & s & "\" is not a value of " & $T)
  elif T is seq:
    var list: T
    for x in v: list.add x.to(typeof(list[0]))
    list
  elif T is array:
    var list: T
    for i in low(T) .. high(T): list[i] = v[ord(i) - ord(low(T))].to(typeof(list[i]))
    list
  elif compiles(fromJs(T, v)): fromJs(T, v)
  elif T is ref:
    if v.isNone: nil
    else:
      var x = T()
      x[] = v.to(typeof(x[]))
      x
  elif T is (tuple | object):
    var x: T
    when compiles(x.js) and compiles(T(js: v)):
      x = T(js: v)
    else:
      for name, field in fieldPairs(x):
        let p = v.getProp(name)
        if not p.isNone: field = p.to(typeof(field))
    x
  else: {.error: "to() cannot make a " & $T & " from a JavaScript value".}

# ---- the dots ------------------------------------------------------------------------------------

func bare(name: string): string {.compileTime.} =
  # Backticks around a name are not part of it.
  for c in name: (if c != '`': result.add c)

template `.`*(o: JsValue; field: untyped): JsValue =
  ## `window.location` reads a property.
  getProp(o, static(bare(astToStr(field))))

template `.=`*(o: JsValue; field, x: untyped) =
  ## `el.scrollTop = 0` sets a property.
  setProp(o, static(bare(astToStr(field))), x)

macro `.()`*(o: JsValue; field: untyped; args: varargs[untyped]): untyped =
  ## `console.log("a", 1)` calls a function. `window.Date.new()` makes a new
  ## object, like `new Date()` in JavaScript.
  result = newCall(bindSym"callArgs", o, newLit(bare(field.repr)))
  for a in args: result.add newCall(bindSym"argOf", a)

{.push experimental: "callOperator".}
macro `()`*(f: JsValue; args: varargs[untyped]): untyped =
  ## Call a value that is itself a function: `let greet = window.greet`, then
  ## `greet("Ada")`.
  result = newCall(bindSym"callArgs", f, newLit(""))
  for a in args: result.add newCall(bindSym"argOf", a)
{.pop.}

template console*: JsValue = getProp(window, "console")
  ## The browser's console: `console.log("hi")`.

proc jsEval*(code: string): JsValue {.discardable.} =
  ## Run a piece of JavaScript and give back its value.
  window.callArgs("eval", toArg(code))

proc jsModule*(name: string): JsValue =
  ## A JavaScript module that the page's settings load under this name, see
  ## `js_modules` in the guide: `let confetti = jsModule("confetti")`.
  scriptContext.callArgs("module", toArg(name))

proc jsObject*(fields: varargs[(string, JsValue)]): JsValue =
  ## A JavaScript object from name and value pairs:
  ## `jsObject({"passive": toJs(true)})`. A tuple is often shorter:
  ## `toJs((passive: true))`.
  result = newObject()
  for (k, v) in fields: result.setProp(k, v)

proc onSettled*(promise: JsValue; done: proc (ok: bool; value: JsValue)) =
  ## Call `done` when a JavaScript promise has an answer.
  bw_then(promise.h, register(proc (a: JsArgs): JsValue =
    done(a[0].truthy, a[1])))

when defined(wasm):
  var heapBase {.importc: "__heap_base", nodecl.}: uint8
  {.emit: "extern unsigned char __heap_base;".}
  proc bw_static_end(): int32 {.exportc, dynlib.} = cast[int32](cast[int](addr heapBase))
