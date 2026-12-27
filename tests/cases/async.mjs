export default [
  { name: 'await, return values, order', code: `
import bindweb
proc one(): int {.async.} =
  await sleep(0.01)
  return 1
proc text(n: int): Future[string] {.async.} =
  let x = await one()
  if n > 5: return "big " & $x
  "small " & $(x + n)
proc list(): seq[int] {.async.} =
  result.add 1
  for i in 2 .. 3:
    await sleep(0.001)
    result.add i
async:
  echo "start"
  echo await text(1)
  echo await text(9)
  echo await list()
  echo await(one()) + await(one())
  echo "end"
echo "after"`, check: async (t) => { await t.soon(300); t.equal(await seen(t), ['start', 'after', 'small 2', 'big 1', '@[1, 2, 3]', '2', 'end']); } },
  { name: 'errors: caught, passed on, shown', code: `
import bindweb
proc bad() {.async.} =
  await sleep(0.001)
  raise newException(ValueError, "went wrong")
proc middle() {.async.} =
  await bad()
  echo "never"
async:
  try: await middle()
  except ValueError as e: echo "caught ", e.msg
  try:
    await sleep(0)
    discard await window.Promise.reject(window.Error.new("from js"))
  except JsError as e: echo "caught ", e.msg
  finally: echo "finally"
  bad()`, check: async (t) => { await t.soon(300); t.equal(await seen(t), ['caught went wrong', 'caught Error: from js', 'finally']); const e = (await t.errors()).join(' '); t.ok(/went wrong/.test(e), `not shown: ${e}`); } },
  { name: 'gather, promises both ways, handlers that wait', html: '<button id="b">b</button><div id="out"></div>', code: `
import bindweb
proc after(n: int): int {.async.} =
  await sleep(0.03 / float(n))
  echo "done ", n
  return n
async:
  echo await gather(@[after(1), after(2), after(3)])
  echo (await window.Promise.resolve(5)).to(int) + 1
  echo await window.eval("(async () => 'js async')()")
window.later = after(4)
window.eval("later.then(v => { globalThis.fromPromise = v })")
onClick "#b":
  echo "clicked"
  await sleep(0.01)
  echo "waited ", this.id`, check: async (t) => {
    await t.page.click('#b'); await t.soon(300);
    const s = await seen(t);
    t.equal(s.filter((l) => /done/.test(l)).sort(), ['done 1', 'done 2', 'done 3', 'done 4']); t.ok(s.includes('@[1, 2, 3]') && s.includes('6') && s.includes('js async'), s.join('|')); t.ok(s.indexOf('clicked') < s.indexOf('waited b') && s.includes('waited b'), s.join('|'));
    t.equal(await t.page.evaluate(() => globalThis.fromPromise), 4);
  } },
  { name: 'await outside async is explained', fails: true, code: `
import bindweb
proc f() =
  await sleep(1)
f()`, check: async (t) => { const e = (await t.errors()).join(' '); t.ok(/only works in code that may wait/.test(e) && /line 4/.test(e), e); } },
  {
    name: 'await on a line of its own needs no discard',
    code: `
import bindweb
let slow = jsEval("(x) => new Promise((ok) => setTimeout(() => ok(x * 2), 5))")
proc number(): Future[int] {.async.} =
  await slow(1)
  try:
    await slow(2)
    if true: await slow(3)
    await sleep(0.001)
  finally: await slow(4)
  await sleep(0.001)
  if true: 7 else: 8
proc last(): Future[int] {.async.} = await number()
async:
  await number()
  await slow(5)
  for i in 1 .. 2: await number()
  let a = if 1 > 0: await slow(21) else: toJs(0)
  let b = (case 3
    of 3: await number()
    else: 0)
  echo await last(), " ", a, " ", b
`,
    check: async (t) => { await t.soon(300); t.equal(await t.page.evaluate(() => globalThis.linesAll.join()), '7 42 7'); },
  },
];
const seen = (t) => t.page.evaluate(() => globalThis.console && (globalThis.linesAll ?? []));
export const setup = {};
