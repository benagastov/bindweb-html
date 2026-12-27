---
title: Keeping data
summary: Variables that survive a reload, files from and to the visitor's device, and files inside the program.
---
## remember

One line keeps a variable for the next visit:

```nim run name=remember.nim
import bindweb

var visits = 0
remember visits        # the old value is back; from now on changes are kept
visits += 1

var notes = @["Reload this page and press Run again"]
remember notes

display "You ran this ", visits, " times"
ui:
  ul:
    for n in notes: li n
  button("Add a note", on_click = notes.add "Note " & $(notes.len + 1))
```

It works with numbers, texts, lists, tables and your own objects. The data stays in this browser on this device. Nobody else sees it, and it is gone when the visitor clears the browser's data.

All pages of one web site share their storage. When two pages use the same variable name for different things, give one another name: `remember(notes, "shop-notes")`.

## storage

The same store by hand:

| | |
|---|---|
| `storage["name"] = "Ada"` | keep a text |
| `storage.get("name", "nobody")` | read it, or take the second value |
| `storage.save("todos", todos)` | keep any value |
| `storage.load("todos", @[])` | read it back into a variable of the same type |
| `"name" in storage`, `storage.del "name"` | is it there, forget it |

Where a browser forbids storage, for example in some private windows, everything still works, but only until the page is closed.

Browsers allow about 5 MB here. For more there is the browser's database, IndexedDB, through [JavaScript](javascript.md).

## Files of the visitor

```nim run name=files.nim
import bindweb
import std/strutils

let open = html.button("Open a text file")
let save = html.button("Save a file")
display open, " ", save

open.onClick:
  let file = await openFile(".txt,.md,.csv")
  if file.name != "":
    display file.name, ": ", file.content.len, " bytes, ", file.content.splitLines.len, " lines"

save.onClick:
  saveFile "hello.txt", "Written by a Nim program.\n"
```

A page can never look at files by itself. The visitor chooses one, or finds yours among the downloads. `file.content` holds the bytes, so pictures and other kinds of files work as well.

## Files inside the program

A program in a page has its own small file system in memory. `readFile`, `writeFile`, `walkDir` and the others work, and everything is gone after a reload.

```nim run name=memory-files.nim
import std/[os, strutils]

createDir "notes"
writeFile "notes/a.txt", "first\nsecond\n"
for kind, path in walkDir("notes"): echo path, " has ", getFileSize(path), " bytes"
echo readFile("notes/a.txt").splitLines[1]
```

To bring files from your web server in, list them in the [settings](settings.md):

```html
<script type="nim-config">
  [files]
  "data/cities.csv" = "cities.csv"
</script>
<script type="nim">
  for line in lines("cities.csv"): echo line
</script>
```

They are loaded before the program starts.
