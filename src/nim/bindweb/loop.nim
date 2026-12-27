## The end of a turn. JavaScript calls into the program (a click, a timer, an
## answer from a server); when that call is over, the page runs `bw_refresh`
## once: first the code that waits for a finished future, then the live views.
## For the library's own modules.

import js

var
  soon: seq[proc ()]
  afterTurn: seq[proc ()]

proc callSoon*(f: proc ()) =
  ## Run `f` when the current turn is over.
  soon.add f

proc everyTurn*(f: proc ()) =
  ## Run `f` at the end of every turn from now on. Live views and `remember` use it.
  afterTurn.add f

proc guarded(f: proc ()) =
  try: f()
  except Exception as e: report(errorText(e))

proc bw_refresh*() {.exportc, dynlib.} =
  while soon.len > 0:
    var now: seq[proc ()]
    swap(now, soon)
    for f in now: guarded(f)
  for f in afterTurn: guarded(f)
