// Typical mistakes: every one gets its line, and an explanation that helps.
// [code, line, part of the title, part of the hint]
const compile = [
  ['ecoh "a"', 1, '`ecoh`', '`echo`'],
  ['echo "a".split(",")', 1, '`split`', 'import std/strutils'],
  ['var x: int = "a"', 1, 'a whole number (int) is needed', 'parseInt'],
  ['echo "a" & 5', 1, 'Only texts can be joined', '`$`'],
  ['import std/httpclient', 1, 'does not work in a web page', 'fetch'],
  ['import foo', 1, '`foo` was not found', 'foo.nim'],
  ['let a = 1\na = 2', 2, '`a` cannot be changed', '`var`'],
  ['proc f(): int = 1\nf()', 2, 'is not used', '`discard`'],
  ['echo "a', 1, 'A text does not end', 'quotation mark'],
  ['echo (1', 1, 'missing', 'brackets'],
  ['import std/strutils\necho parseInt(5)', 2, '`parseInt` cannot be called', ''],
  ['var x = 1\nvar x = 2', 2, '`x` exists already', 'leave out'],
  ["echo 'hello'", 1, 'double quotation marks', '"text"'],
  ['print("x")', 1, '`print`', 'echo'],
  ['for i in range(10): echo i', 1, '`range`', '0 ..< 10'],
  ['echo sqrt(2.0)', 1, '`sqrt`', 'import std/math'],
  ['if true:\necho 1', 2, 'indentation', ''],
  ['if true:\n\techo 1', 2, 'tab', 'spaces'],
  ['type A = object\n  x: int\nvar a: A\necho a.y', 4, 'no field or proc called `y`', ''],
  ['import bindweb\npage["#a"].txet = "a"', 2, '`txet`', '`text`'],
  ['import bindweb\nlet n: int = window.innerWidth', 2, 'JavaScript value', '.to(int)'],
  ['import bindweb\necho window.innerWidth * 2', 2, 'cannot calculate with a JavaScript value', '.to(int)'],
  ['import bindweb\nproc f() =\n  await sleep(1)', 3, 'may wait', '{.async.}'],
  ['import bindweb\nproc f(list: var seq[string]) =\n  page.onClick: list.add "a"\nvar mine: seq[string]\nf(mine)', 3, '`list` cannot be used in code that runs later', 'copy'],
  ['type T = object\n  got: bool\nvar items = @[T()]\nfor item in items: item.got = true', 4, 'cannot be changed', 'ref object'],
  ['import bindweb\nui: input(model = x)', 2, '`x` is a proc here', 'var x'],
  ['import bindweb\nlet w = window.location.href.len + document.title', 2, 'cannot calculate with a JavaScript value', 'document.title.to(int)'],
];
const run = [
  ['let a = @[1, 2]\nlet i = a.len\necho a[i]', 3, 'no entry 2 in the list', 'numbered 0 to 1'],
  ['import std/strutils\nlet s = "x1"\necho parseInt(s)', 3, 'is not a whole number', 'ValueError'],
  ['import std/tables\nlet t = {"a": 1}.toTable\nlet k = "b"\necho t[k]', 4, 'nothing under', 'getOrDefault'],
  ['var n = 0\necho 5 div n', 2, 'divided by zero', ''],
  ['var n = 2_000_000_000\nn += n\necho n', 2, 'too large', 'int64'],
  ['echo readFile("nothing.txt")', 1, '`nothing.txt` is not there', 'files'],
  ['import bindweb\npage["#outt"].text = "a"', 2, 'Nothing on the page matches "#outt". Did you mean "#out"?', ''],
  ['import bindweb\nwindow.navigatr.language.to(string).echo', 2, '`language` was used on a JavaScript value that is undefined', 'spelling'],
  ['import bindweb\nwindow.docment.title = "x"', 2, 'JavaScript', 'case-sensitive'],
  ['proc f(n: int): int = f(n + 1) + 1\necho f(0)', 2, 'without an end', 'stop'],
  ['quit("The shop is closed.")', 0, 'The shop is closed.', ''],
  ['quit(3)', 0, 'ended itself with the code 3', ''],
];

const box = (t) => t.page.evaluate(() => { const r = globalThis.program.report; return { title: r.title, hint: r.hint, line: r.frame?.find((l) => l.hit)?.n ?? 0 }; });
const check = (list) => async (t) => {
  for (const [code, line, title, hint] of list) {
    const { ok } = await t.run(code);
    const e = ok ? { title: '(no mistake found)', hint: '', line: 0 } : await box(t);
    t.ok(!ok && e.line === line && e.title.includes(title) && (e.hint ?? '').includes(hint), `${JSON.stringify(code)}\n         line ${e.line}: ${e.title} | ${e.hint}`);
  }
};
export default [
  { name: 'found by the compiler', check: check(compile) },
  { name: 'found while running', check: check(run) },
];
