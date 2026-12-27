## Start and end of a page's program. The page loader puts the scripts of a page
## between these two; you never import this module yourself.

import js

when defined(wasm):
  onUnhandledException = proc (message: string) {.nimcall, gcsafe.} =
    {.cast(gcsafe).}: report(message, 1)
    quit(1)

template bwScript*(i: int) =
  ## The code that follows comes from script number `i` of the page.
  scriptContext.runArgs("enter", toArg(int32(i)))

proc bwReady*() =
  ## End start-up here instead of returning. Nim would now destroy every global
  ## variable, although event handlers go on using them.
  scriptContext.runArgs("enter", toArg(-1'i32))
  quit(0)
