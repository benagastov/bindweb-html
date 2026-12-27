const html = `<h1 id="title" class="a b">Hello</h1><ul id="list"><li class="item">one</li><li class="item">two</li></ul>
<input id="name" value="Ada"><input id="n" type="number" value="4.5"><input id="c" type="checkbox"><a id="link" href="/x" data-user-id="7">x</a><div id="out"></div>`;
export default [
  { name: 'read and change', html, code: `
import bindweb
let t = page["#title"]
echo t.text, " ", t.tagName, " ", t.id, " ", page["title"].text
t.text = "<b>safe</b>"
echo t.innerHtml
t.innerHtml = "<b>bold</b>"
echo t.text, " ", t["b"].tagName
page["#name"].value = "Bob"
echo page["#name"].value, " ", page["#n"].number * 2, " ", page["#c"].checked
page["#c"].checked = true
echo page["#c"].checked, " ", page["#link"].attrs["href"], " ", page["#link"].data["user-id"], " ", page["#link"].data["userId"]
page["#link"].data["user-id"] = 9
page["#link"].attrs["title"] = "t"
echo "title" in page["#link"].attrs, " ", "nope" in page["#link"].attrs
page["#link"].attrs.del "title"
echo page["#link"]`, echo: `Hello h1 title Hello
&lt;b&gt;safe&lt;/b&gt;
bold b
Bob 9.0 false
true /x 7 7
true false
<a id="link" href="/x" data-user-id="9">` },
  { name: 'classes and style', html, code: `
import bindweb
let t = page["#title"]
echo t.classes, " ", "a" in t.classes, " ", "z" in t.classes, " ", t.classes.len
t.classes.add "c", "d"
t.classes.remove "a"
t.classes.toggle "b"
t.classes.toggle "e", 1 > 0
echo t.classes
for c in t.classes: echo c
t.style.color = "red"
t.style.fontSize = "20px"
t.style["background-color"] = "blue"
echo t.style.color, " ", t.style["font-size"], " ", t.style.background_color, " ", "color" in t.style
t.style.del "color"
echo t.style.color.len`, echo: `a b true false 2
c d e
c
d
e
red 20px blue true
0` },
  { name: 'find, walk, add, remove', html, code: `
import bindweb
echo page.find(".item").len, " ", page.find("li")[1].text, " ", page["#list"].find("li").len, " ", "#list" in page, " ", ".none" in page
for el in page.find("li"): el.text = el.text & "!"
let list = page["#list"]
list.append(html.li("three"), html.li("four", class = "item"))
list.add "text"
list.prepend html.li("zero")
list.children[1].before html.li("half")
list.children[^1].after "end"
page.find("li")[0].remove
echo list.text, " ", list.children.len
echo list.children[0].next.text, " ", list.children[1].previous.text, " ", list.parent.id, " ", list.next.id
echo list["li"].closest("ul").id, " ", list["li"].matches("li"), " ", list["li"].closest("table").isNone
let copy = list.clone()
copy.clear
echo copy.children.len, " ", list.children.len
list.children[0].replace html.li("new")
echo list.children[0].text
page.find("li").hide
echo page.find("li")[2].hidden`, echo: `2 two 2 true false
halfone!two!threefourendtext 5
one! half test name
list true true
0 5
new
true` },
  { name: 'a missing element explains itself', html, code: `
import bindweb
try: page["#titel"].text = "x"
except JsError as e: echo e.msg
try: page[".itme"].text = "x"
except JsError as e: echo e.msg
echo page["h1"].text
try: page["#list"]["b"].text = "x"
except JsError as e: echo e.msg`, echo: `Error: Nothing on the page matches "#titel". Did you mean "#title"?
Error: Nothing on the page matches ".itme". Did you mean ".item"?
Hello
Error: Nothing inside <ul id="list"> matches "b".` },
  { name: 'the page itself', html, code: `
import bindweb
page.title = "New title"
echo page.title, " ", page.body.tagName, " ", page.head.tagName
echo page.query("nothing", "default")
page.addStyle "#title { color: rgb(1, 2, 3) }"
echo window.getComputedStyle(page["#title"]).color
let r = page["#title"].rect
echo r.width > 10, r.height > 5`, echo: `New title body head
default
rgb(1, 2, 3)
truetrue` },
  { name: 'making elements', code: `
import bindweb
var pressed = 0
let price = 2.5
let box = html.div(class = "card", data_id = 5, aria_label = "Milk"):
  h2 "Milk"
  p "costs ", price, " euro"
  if price > 2: b "expensive"
  else: i "cheap"
  ul(class = "tags"):
    for i, tag in ["cold", "white"]:
      li(tag, class = {"first": i == 0})
  case int(price)
  of 1: "one"
  of 2: "two"
  else: "more"
  button("Buy", id = "buy", on_click = pressed += 1)
  input(type = "text", disabled = true, value = "v")
page["#out"].append box
echo box
echo box["p"].text, "|", box["b"].text, "|", box[".tags"].innerHtml
echo box["input"].value, " ", box["input"].disabled
page["#buy"].click
page["#buy"].click
echo pressed
page["#out"].append html.p("styled", style = {"color": "red", "margin": "0px"}), @[html.i("a"), html.i("b")], Html("<u>raw</u>"), 7
echo page["#out"].children[^1].text, " ", page["#out"]["p[style]"].style.color
echo html.my_widget(some_thing = "x")
let s = html.svg(viewBox = "0 0 10 10"):
  circle(cx = 5, cy = 5, r = 4, stroke_width = 2)
echo s.innerHtml, " ", s["circle"].js.namespaceURI`, echo: `<div class="card" data-id="5" aria-label="Milk">
costs 2.5 euro|expensive|<li class="first">cold</li><li>white</li>
v true
2
raw red
<my-widget some-thing="x">
<circle cx="5" cy="5" r="4" stroke-width="2"></circle> http://www.w3.org/2000/svg` },
  { name: 'fill an element with a block', html, code: `
import bindweb
page["#out"].build:
  p "a"
  p "b"
echo page["#out"].innerHtml
proc header(text: string): Element = html.h4("* ", text)
page["#out"].build:
  header("mine")
echo page["#out"].children[^1].tagName`, echo: `<p>a</p><p>b</p>
h4` },
];
