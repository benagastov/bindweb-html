import bindweb
import std/sequtils

type Task = ref object
  text: string
  done: bool

var text = ""
var tasks = @[Task(text: "Change main.nim and save it")]
remember tasks                  # the list is still here on the next visit

proc left(): int = tasks.countIt(not it.done)

proc add() =
  if text.len > 0:
    tasks.add Task(text: text)
    text = ""
