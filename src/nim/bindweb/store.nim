## Keeping things: `storage` remembers values in this browser, also after the
## page is closed. Files can be opened from and saved to the visitor's device.
##
## ```nim
## import bindweb
##
## storage["name"] = "Ada"
## echo storage.get("name", "nobody")
##
## type Todo = object
##   title: string
##   done: bool
##
## var todos = @[Todo(title: "Try BindWeb")]
## remember todos          # the list from last time; from now on every change is kept
## ```

import js, aio, loop

type
  Storage* = object
    ## The type of `storage`.
  PickedFile* = object
    ## A file someone chose, see `openFile`.
    name*: string
      ## Its name, "" when nothing was chosen.
    content*: string
      ## Its bytes; for a text file, its text.

const storage* = Storage()
  ## Text and data that stay in this browser. Every web site has its own.

proc box(): JsValue = helpers.callArgs("storage")

proc contains*(s: Storage; key: string): bool = not box().callArgs("getItem", toArg(key)).isNull
  ## Whether something is kept under this name.
proc get*(s: Storage; key: string; default = ""): string =
  ## The text kept under a name.
  let v = box().callArgs("getItem", toArg(key))
  if v.isNull: default else: $v
proc `[]`*(s: Storage; key: string): string = s.get(key)
proc `[]=`*(s: Storage; key, value: string) = box().runArgs("setItem", toArg(key), toArg(value))
proc del*(s: Storage; key: string) = box().runArgs("removeItem", toArg(key))
  ## Forget one name.
proc clear*(s: Storage) = box().runArgs("clear")
  ## Forget everything this web site kept.

proc packed*[T](value: T): string = window.getProp("JSON").stringArgs("stringify", argOf(value))
  ## Any value as JSON text.
proc save*[T](s: Storage; key: string; value: T) =
  ## Keep any value: numbers, lists, your own objects.
  s[key] = packed(value)
proc load*[T](s: Storage; key: string; default: T): T =
  ## Get back what `save` kept, or `default` when there is nothing (or when it
  ## does not fit the type any more).
  if key notin s: return default
  try: window.getProp("JSON").callArgs("parse", toArg(s[key])).to(T)
  except JsError: default

template remember*(variable: untyped; key = "") =
  ## Keep a variable for the next visit. It gets its old value right here, when
  ## there is one, and after every event a changed value is kept.
  ##
  ## The variable's own name is the name in `storage`. Pages of the same web
  ## site share their storage, so give a `key` when two of them use the same name:
  ## `remember(tasks, "shopping")`.
  block:
    let name = if key.len > 0: key else: astToStr(variable)
    variable = storage.load(name, variable)
    var kept = packed(variable)
    everyTurn(proc () =
      let now = packed(variable)
      if now != kept:
        kept = now
        storage[name] = now)

proc openFile*(accept = ""): Future[PickedFile] {.async.} =
  ## Let the visitor choose a file: `let f = await openFile(".csv")`. Browsers
  ## only allow this right after a click.
  let file = await helpers.callArgs("pickFile", toArg(accept))
  if not file.isNone:
    result.name = file.getString("name")
    result.content = (await file.callArgs("arrayBuffer")).bytes

proc saveFile*(name, content: string; kind = "text/plain") =
  ## Give the visitor a file to keep: `saveFile("notes.txt", text)`.
  helpers.runArgs("saveFile", toArg(name), toArg(Bytes(content)), toArg(kind))
