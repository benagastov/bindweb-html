---
title: Talking to servers
menu: Servers
summary: `await fetch(url)` gets data. JSON goes straight into your own types.
---
```nim run network name=fetch.nim
import bindweb
import std/strformat

type
  Current = object
    temperature_2m, wind_speed_10m: float
  Weather = object
    current: Current

async:
  let url = "https://api.open-meteo.com/v1/forecast?latitude=35.68&longitude=139.69&current=temperature_2m,wind_speed_10m"
  let w = await fetch(url).json(Weather)
  display fmt"Tokyo has {w.current.temperature_2m} degrees and wind of {w.current.wind_speed_10m} km/h."
```

The type says what you want from the answer. BindWeb fills it field by field, by name. What the answer has beyond that is ignored, what is missing stays empty.

## Getting

| | |
|---|---|
| `await fetch(url).text()` | the answer as text |
| `await fetch(url).json(MyType)` | as a type of your own, also `seq[MyType]` |
| `await fetch(url).json()` | as a JavaScript value: `data.items[0].name.to(string)` |
| `await fetch(url).bytes()` | as bytes, in a string |

All of these raise an error when the server answers with one, for example 404. To look yourself, wait for the answer first:

```nim
let answer = await fetch("/api/me")
if answer.ok: greet await answer.json(User)
elif answer.status == 401: page.go "/login"
```

## Sending

A `body` makes it a POST. Texts are sent as they are, everything else as JSON.

```nim
type Note = object
  title, text: string

let saved = await fetch("/api/notes", body = Note(title: "Tea", text: "Buy some"))
echo saved.status

discard await fetch("/api/notes/3", verb = "DELETE")
let mine = await fetch("/api/notes", headers = {"Authorization": "Bearer " & token}).json(seq[Note])
```

## Errors

```nim run network name=fetch-errors.nim
import bindweb

async:
  try:
    echo await fetch("no-such-file.txt").text()
  except HttpError as e:
    echo "The server says ", e.status
  except CatchableError as e:
    echo "No answer: ", e.msg
```

`HttpError` means the server answered, but not with what you asked for. Any other error means that there was no answer: no network, a wrong address, or a server that does not allow it.

## "Not allowed"

Browsers only let a page read from *other* web sites when these agree. If a request fails with a message about CORS, the other server has not agreed, and no code in your page can change that. Public services for use in web pages allow it. Otherwise your own server has to pass the data on.

## A line that stays open

With a WebSocket both sides can talk at any time, for chats, games and live data:

```nim
let line = connect("wss://example.com/chat")
line.onOpen = proc () = line.send "hello"
line.onMessage = proc (message: string) = display message
line.onClose = proc () = display "The line is closed."
```
