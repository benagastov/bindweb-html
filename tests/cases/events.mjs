const html = `<button id="a">A</button><button id="b" class="x"><b id="inner">B</b></button><input id="t"><form id="f"><input id="fi" name="q"><button>send</button></form><div id="out"></div>`;
const lines = (t) => t.page.evaluate(() => globalThis.seen.join('\n'));
const listenIn = `
import bindweb
window.seen = newSeq[string]()
proc say(s: string) = window.seen.push(s)
`;
export default [
  { name: 'clicks: block, proc, pragma, element, later elements', html, code: `${listenIn}
onClick "#a": say "block " & this.id & " " & event.name
proc plain() = say "plain"
proc withEvent(e: Event) = say "event " & e.target.id
proc both(e: Event; el: Element) = say "both " & el.id
onClick("#a", plain)
onClick("#a", withEvent)
onClick("#b", both)
proc tagged() {.onClick: "#a".} = say "pragma"
onClick page["#b"]: say "element"
onClick ".later": say "later " & this.text
page["#out"].append html.button("new", class = "later")`,
    check: async (t) => {
      await t.page.click('#a'); await t.page.click('#inner'); await t.page.click('.later');
      t.equal(await lines(t), 'block a click\nplain\nevent a\npragma\nelement\nboth b\nlater new');
    } },
  { name: 'stop, once, wait', html, code: `${listenIn}
let l = onClick("#a", proc () = say "never")
l.stop()
onClick "#a", once = true: say "once"
onInput "#t", wait = 0.1: say "typed " & this.value`,
    check: async (t) => {
      await t.page.click('#a'); await t.page.click('#a'); await t.page.type('#t', 'abc'); await t.soon(250);
      t.equal(await lines(t), 'once\ntyped abc');
    } },
  { name: 'keys', html, code: `${listenIn}
onKey "Enter", "#t": say "enter " & this.value
onKey "ctrl+s": say "save"
onKey "ArrowUp": say "up"
whenever "keydown", "#t": say "key " & event.key`,
    check: async (t) => {
      await t.page.click('#t'); await t.page.keyboard.type('hi'); await t.page.keyboard.press('Enter'); await t.page.keyboard.press('Control+s'); await t.page.keyboard.press('ArrowUp');
      t.equal(await lines(t), 'key h\nkey i\nenter hi\nkey Enter\nkey Control\nkey s\nsave\nkey ArrowUp\nup');
    } },
  { name: 'forms do not reload the page', html, code: `${listenIn}
onSubmit "#f": say "sent " & this["#fi"].value`,
    check: async (t) => { await t.page.fill('#fi', 'x'); await t.page.keyboard.press('Enter'); await t.soon(); t.equal(await lines(t), 'sent x'); } },
  { name: 'events that do not bubble', html, code: `${listenIn}
whenever "focus", "#t": say "focus"
whenever "blur", "#t": say "blur"
whenever "mouseenter", "#b": say "over " & this.id
whenever "resize", window: say "resize"
whenever "scroll", "#out": say "scroll"`,
    check: async (t) => {
      await t.page.focus('#t'); await t.page.focus('#fi'); await t.page.hover('#b');
      await t.page.setViewportSize({ width: 900, height: 700 }); await t.soon(100);
      t.equal([...new Set((await lines(t)).split('\n'))], ['focus', 'blur', 'over b', 'resize']);
    } },
  { name: 'own events and stopPropagation', html, code: `${listenIn}
whenever "saved": say "saved " & $event.detail.id & " " & $event.detail.name
emit "saved", (id: 3, name: "Ada")
emit "saved", (id: 4, name: "Bob")
onClick "#inner":
  say "inner"
  event.stopPropagation()
onClick "#b": say "outer"`,
    check: async (t) => { await t.page.click('#inner'); t.equal(await lines(t), 'saved 3 Ada\nsaved 4 Bob\ninner'); } },
  { name: 'timers and frames', html, code: `${listenIn}
var n = 0
var t: Timer
t = every(0.02):
  inc n
  if n == 3: (say "three"; t.stop())
after 0.01: say "after"
var frames = 0
var f: Timer
f = eachFrame:
  inc frames
  if frames == 3: (say "frames " & $(dt > 0 and dt < 1); f.stop())`,
    check: async (t) => { await t.soon(500); t.equal((await lines(t)).split('\n').sort(), ['after', 'frames true', 'three']); } },
  { name: 'a handler that fails does not stop the others', html, code: `${listenIn}
onClick "#a":
  let list = @[1, 2]
  say $list[5]
onClick "#b": say "still here"`,
    check: async (t) => {
      await t.page.click('#a'); await t.page.click('#b'); t.equal(await lines(t), 'still here');
      const e = (await t.errors()).join(' '); t.ok(/There is no entry 5 in the list\./.test(e) && /It has 2, numbered 0 to 1/.test(e), `error box says: ${e}`); t.ok(/line 8/.test(e), `no line number: ${e}`);
    } },
];
