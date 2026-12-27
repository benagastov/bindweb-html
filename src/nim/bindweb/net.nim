## Talking to servers.
##
## ```nim
## import bindweb
##
## type City = object
##   name: string
##   people: int
##
## proc load() {.async.} =
##   let cities = await fetch("cities.json").json(seq[City])
##   for c in cities: display c.name
##
##   let saved = await fetch("/api/cities", body = City(name: "Kyoto", people: 1_440_000))
##   if saved.ok: display "saved"
##
## load()
## ```

import js, aio

type
  Response* = object
    ## What a server answered.
    js*: JsValue

  HttpError* = object of CatchableError
    ## The server answered with an error, for example 404 (not found).
    status*: int
      ## The number of the error.

  Socket* = ref object
    ## An open line to a server, see `connect`.
    js*: JsValue
    onOpen*: proc ()
    onMessage*: proc (message: string)
    onClose*: proc ()

proc status*(r: Response): int = int(r.js.getFloat("status"))
  ## 200 when all is well, 404 when there is nothing at this address, ...
proc ok*(r: Response): bool = r.js.getBool("ok")
  ## Whether the server did what it was asked.
proc header*(r: Response; name: string): string =
  ## One line of the answer's head: `r.header("content-type")`.
  r.js.getProp("headers").stringArgs("get", toArg(name))

proc text*(r: Response): Future[string] {.async.} =
  ## The answer as text.
  return (await r.js.callArgs("text")).to(string)
proc json*(r: Response): Future[JsValue] {.async.} =
  ## The answer as data: `data["name"]`, `data.items[0].price.to(float)`.
  return await r.js.callArgs("json")
proc json*[T](r: Response; t: typedesc[T]): Future[T] {.async.} =
  ## The answer as a type of your own.
  return (await r.js.callArgs("json")).to(T)
proc bytes*(r: Response): Future[string] {.async.} =
  ## The answer as raw bytes.
  return (await r.js.callArgs("arrayBuffer")).bytes

proc request(url, verb: string; body: JsValue; hasBody, isJson: bool; headers: seq[(string, string)]): Future[Response] {.async.} =
  let options = newObject()
  options.setArg("method", toArg(if verb.len > 0: verb elif hasBody: "POST" else: "GET"))
  let head = newObject()
  if isJson: head.setArg("Content-Type", toArg("application/json"))
  for (k, v) in headers: head.setArg(k, toArg(v))
  options.setArg("headers", toArg(head))
  if hasBody:
    if isJson: options.setArg("body", toArg(window.getProp("JSON").callArgs("stringify", toArg(body))))
    else: options.setArg("body", toArg(body))
  return Response(js: await window.callArgs("fetch", toArg(url), toArg(options)))

proc fetch*(url: string; verb = ""; headers: openArray[(string, string)] = []): Future[Response] =
  ## Ask a server for something. `await` gives a `Response`; or go straight to
  ## what you want: `await fetch(url).text()`, `.json()`, `.json(MyType)`.
  request(url, verb, undefined, false, false, @headers)

proc fetch*[T](url: string; body: T; verb = ""; headers: openArray[(string, string)] = []): Future[Response] =
  ## Send something to a server. Text and `Bytes` are sent as they are, anything
  ## else as JSON. The verb is POST unless you name another one:
  ## `fetch("/api/notes/3", verb = "PUT", body = note)`.
  when T is string or T is Bytes or T is JsValue:
    request(url, verb, toJs(body), true, false, @headers)
  else: request(url, verb, toJs(body), true, true, @headers)

proc good(f: Future[Response]): Future[Response] {.async.} =
  let r = await f
  if not r.ok:
    let e = newException(HttpError, "The server answered " & $r.status & " " &
      r.js.getString("statusText") & " for " & r.js.getString("url"))
    e.status = r.status
    raise e
  return r

proc text*(f: Future[Response]): Future[string] {.async.} =
  ## `await fetch(url).text()`: the text, or an `HttpError`.
  let r = await good(f)
  return await r.text()
proc json*(f: Future[Response]): Future[JsValue] {.async.} =
  ## `await fetch(url).json()`: the data, or an `HttpError`.
  let r = await good(f)
  return await r.json()
proc json*[T](f: Future[Response]; t: typedesc[T]): Future[T] {.async.} =
  ## `await fetch(url).json(seq[City])`: the data in a type of your own.
  let r = await good(f)
  return (await r.js.callArgs("json")).to(T)
proc bytes*(f: Future[Response]): Future[string] {.async.} =
  let r = await good(f)
  return await r.bytes()

proc connect*(url: string): Socket =
  ## Open a WebSocket, a line on which both sides can talk at any time.
  ##
  ## ```nim
  ## let line = connect("wss://example.com/chat")
  ## line.onMessage = proc (message: string) = display message
  ## line.onOpen = proc () = line.send("hello")
  ## ```
  let s = Socket(js: window.getProp("WebSocket").newArgs(toArg(url)))
  s.js.setArg("onopen", argOf(proc () = (if not s.onOpen.isNil: s.onOpen())))
  s.js.setArg("onclose", argOf(proc () = (if not s.onClose.isNil: s.onClose())))
  s.js.setArg("onmessage", argOf(proc (e: JsValue) =
    if not s.onMessage.isNil: s.onMessage(e.getString("data"))))
  s
proc send*(s: Socket; message: string) = s.js.runArgs("send", toArg(message))
  ## Say something. Wait for `onOpen` first.
proc close*(s: Socket) = s.js.runArgs("close")
  ## Hang up.
