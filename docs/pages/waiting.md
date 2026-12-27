---
title: Waiting: async and await
menu: Waiting
summary: Some things take time. `await` waits for them while the page goes on working.
---
```nim run name=waiting.nim
import bindweb

let state = html.b("Ready")
let button = html.button("Boil water")
display button, " ", state

button.onClick:
  button.disabled = true
  for i in countdown(3, 1):
    state.text = "Ready in " & $i
    await sleep(1)
  state.text = "It boils!"
  button.disabled = false
```

While the program waits, the page stays alive: you can scroll, type, and press other buttons.

## Where await works

In the blocks of `onClick`, `whenever`, `every` and `after`, as above. Anywhere else, mark a proc with `{.async.}`:

```nim run name=async.nim
import bindweb

proc cook(what: string; seconds: float): Future[string] {.async.} =
  await sleep(seconds)
  return what & " is ready"

proc dinner() {.async.} =
  echo await cook("Rice", 0.5)          # one after the other
  echo await cook("Soup", 0.3)

  let both = await gather(@[cook("Fish", 0.6), cook("Salad", 0.2)])   # at the same time
  echo both

dinner()
```

- A proc that gives back a value says so with `Future[...]`.
- Call an async proc without `await` and it runs on its own.
- `async:` in front of a block runs that block right away. Use it at the top of a script, where there is no proc around.

## JavaScript promises

Everything in a browser that takes time gives back a promise. `await` takes those too:

```nim run name=promise.nim
import bindweb

async:
  let battery = await window.navigator.storage.estimate()
  echo "This page may keep about ", battery.quota.to(float) / 1e9, " GB"
```

## When it goes wrong

Errors arrive at the `await`, so `try` works as usual. An error that nobody catches is shown in the error box, so it cannot get lost.

```nim run name=async-errors.nim
import bindweb

proc risky() {.async.} =
  await sleep(0.1)
  raise newException(ValueError, "the milk is sour")

async:
  try: await risky()
  except ValueError as e: echo "Problem: ", e.msg
```

## Long calculations

`await` helps with waiting, not with calculating. While a long calculation runs, the page cannot react. Give the browser a chance now and then:

```nim
for i in 0 ..< huge:
  calculate i
  if i mod 1000 == 0: await nextFrame()
```
