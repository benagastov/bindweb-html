## BindWeb: web apps in Nim, right in the HTML page.
##
## `import bindweb` gives you everything below. Each part has its own page with
## all details:
##
## * `page` and elements: `page["#name"].text = "Ada"` (bindweb/dom)
## * events and timers: `onClick "#save": ...`, `every 1.0: ...` (bindweb/events)
## * making elements: `html.h1("Hello")` (bindweb/tags)
## * live views: `ui "#app": ...` (bindweb/live)
## * showing values: `display x` (bindweb/show)
## * waiting: `async`, `await`, `sleep` (bindweb/aio)
## * servers: `await fetch(url).json()` (bindweb/net)
## * keeping data: `storage`, `openFile`, `saveFile` (bindweb/store)
## * everything JavaScript has: `window`, `document`, `console` (bindweb/js)

import bindweb/[js, aio, dom, events, tags, live, show, net, store]

export js except JsArg, toArg, argOf, procArg, functionArg, getProp, setProp, setArg, getString, getFloat,
  getBool, callArgs, runArgs, stringArgs, floatArgs, boolArgs, newArgs, handle, ownHandle, register, report,
  errorText, helpers, scriptContext, Handler
export aio except FutureBase, start, usesAwait, asyncBody, onFinish
export dom except put
export events except callHandler, handlerProc, settle, targetOf, noOptions, wholePage, listen, startTimer, startFrames
export tags except attribute, handler, model, addNode, makeElement, buildInto, attrName, tagOf
export live except connectHandler, bwHandler, placeOf, scriptPlace, mount
export show except picture, displayIn
export net, store
