// explain.js - says in plain words what the compiler or a stopped program
// means, and what to try. The original message is always kept beside it.

import { closest } from './words.js';

/** Nim modules that cannot work in a page, and what to use instead. */
const NOT_IN_A_PAGE = {
  httpclient: 'A page cannot open sockets. Use `await fetch(url).text()` from bindweb.',
  net: 'A page cannot open sockets. Use `fetch` or `connect` from bindweb.',
  asyncnet: 'A page cannot open sockets. Use `fetch` or `connect` from bindweb.',
  nativesockets: 'A page cannot open sockets. Use `fetch` or `connect` from bindweb.',
  asyncdispatch: 'BindWeb has its own `async` and `await`: `import bindweb` is enough.',
  asyncjs: 'BindWeb has its own `async` and `await`: `import bindweb` is enough.',
  asyncfutures: 'BindWeb has its own `async` and `await`: `import bindweb` is enough.',
  asyncmacro: 'BindWeb has its own `async` and `await`: `import bindweb` is enough.',
  asynchttpserver: 'A page cannot be a server. Run the server with normal Nim, and talk to it with `fetch`.',
  asyncfile: 'Files in a page are in memory. `readFile` and `writeFile` work directly.',
  osproc: 'A page cannot start other programs.',
  browsers: 'The program already runs in the browser. Use `page.go(url)` or `window.open(url)`.',
  dom: 'This is for Nim\'s JavaScript backend. Use `page` and `document` from bindweb.',
  jsffi: 'This is for Nim\'s JavaScript backend. Use `window` and `document` from bindweb.',
  re: 'Regular expressions need a C library that is not here. Try std/pegs, std/strscans, or JavaScript\'s: `window.RegExp.new("[0-9]+").exec(text)`.',
  nre: 'Regular expressions need a C library that is not here. Try std/pegs, std/strscans, or JavaScript\'s: `window.RegExp.new("[0-9]+").exec(text)`.',
  threadpool: 'A page\'s program has one thread. Long work can be split up with `await sleep(0)`.',
  typedthreads: 'A page\'s program has one thread. Long work can be split up with `await sleep(0)`.',
  locks: 'A page\'s program has one thread, so it needs no locks.',
  db_sqlite: 'There is no database in a page. Keep data with `storage`, or ask a server with `fetch`.',
  smtp: 'A page cannot send mail by itself. Ask a server to do it, with `fetch`.',
  memfiles: 'Files in a page are already in memory: use `readFile`.',
  selectors: 'A page cannot wait on sockets. Use `await`.',
};

const code = (s) => `\`${s}\``;

/** The parts of "a, f(b, c), "d, e"" between the commas at the outermost level. */
function split(text, by = ',') {
  const out = []; let depth = 0, quoted = false, from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' && text[i - 1] !== '\\') quoted = !quoted;
    if (quoted) continue;
    if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--;
    else if (!depth && text.startsWith(by, i)) { out.push(text.slice(from, i)); from = i + by.length; }
  }
  return [...out, text.slice(from)];
}
/** Nim shows `window.name` as getProp(JsValue(h: 4), "name"). This says it the way it was written. */
export function natural(text) {
  text = text.replace(/\bJsValue\(h: 4\)/g, 'window').replace(/\bJsValue\(h: 7\)/g, 'document').replace(/`gensym\d+/g, '');
  for (let guard = 0; guard < 200; guard++) {
    const all = [...text.matchAll(/\b(getProp|callArgs|toArg|argOf|toJs)\(/g)], m = all[all.length - 1];      // the innermost ones come last
    if (!m) break;
    let end = m.index + m[0].length - 1, depth = 0, quoted = false;
    do { const c = text[end]; if (c === '"' && text[end - 1] !== '\\') quoted = !quoted; if (!quoted) depth += '([{'.includes(c) ? 1 : ')]}'.includes(c) ? -1 : 0; end++; } while (depth && end < text.length);
    const args = split(text.slice(m.index + m[0].length, end - 1)).map((s) => s.trim()), name = /^"([\w$]*)"$/.exec(args[1] ?? '')?.[1];
    const made = m[1] === 'getProp' && name ? `${args[0]}.${name}`
      : m[1] === 'callArgs' && name != null ? `${args[0]}${name && `.${name}`}(${(args[2] ?? '[]').replace(/^\[|\]$/g, '')})`
        : args.length === 1 ? args[0] : `${m[1]}\u200b(${args.join(', ')})`;
    text = text.slice(0, m.index) + made + text.slice(end);
  }
  return text.replace(/\u200b/g, '');
}
const short = (s, n = 80) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// [pattern, (match, context) => [title, hint]] - the first that fits is used.
const COMPILE = [
  [/^undeclared identifier: '([^']+)'/, ([, name], c) => {
    const modules = c.modules ?? [];
    if (modules.length) return [`Nim does not know the name ${code(name)} here.`, `It is part of Nim's standard library. Add ${modules.slice(0, 2).map((m) => code(`import std/${m}`)).join(' or ')} at the top.`];
    const guess = ELSEWHERE[name];
    if (guess) return [`Nim does not know the name ${code(name)}.`, guess];
    const near = c.candidates?.[0] ?? c.near;
    if (near) return [`Nim does not know the name ${code(name)}.`, `Did you mean ${code(near)}?`];
    return [`Nim does not know the name ${code(name)}.`, `Check the spelling. A new variable needs ${code(`var ${name} = ...`)} (or ${code('let')}, when it never changes).`];
  }],
  [/^undeclared field: '([^']+?)=?' for type ([^\s\[]+)/, ([, name, type], c) => [`${code(type.replace(/^.*\./, ''))} has no field or proc called ${code(name)}.`, c.modules?.length ? `${code(name)} is in the standard library: add ${code(`import std/${c.modules[0]}`)} at the top.` : c.near ? `Did you mean ${code(c.near)}?` : 'Check the spelling, and whether the value has the type you think it has.']],
  [/^attempting to call undeclared routine: '([^']+)'/, ([, name], c) => [`There is no proc called ${code(name)}.`, c.modules?.length ? `It is in the standard library: add ${code(`import std/${c.modules[0]}`)} at the top.` : 'Check the spelling, or write the proc above the place where you use it.']],
  [/^attempting to call routine: '([^']+)'/, ([, name], c) => [`${code(name)} cannot be called like this.`, c.modules?.length ? `It is in the standard library: add ${code(`import std/${c.modules[0]}`)} at the top.` : 'Check what it needs in the brackets.']],
  [/^cannot open file: ([^\s]+)/, ([, file]) => {
    const name = file.replace(/^(std|pure|impure)\//, '').replace(/\.nim$/, '');
    if (NOT_IN_A_PAGE[name]) return [`${code(file)} does not work in a web page.`, NOT_IN_A_PAGE[name]];
    if (/^std\//.test(file)) return [`There is no standard module called ${code(name)}.`, 'Check the spelling. The guide has a list of the modules that work in a page.'];
    return [`The module ${code(file)} was not found.`, `Put ${code(`${name}.nim`)} next to the page, or name it under ${code('files')} or ${code('packages')} in the page's settings.`];
  }],
  [/^type mismatch: got '[^']+' for '[\s\S]*?' but expected 'range = /, () => ['`range` is a type in Nim, not a way to count.', ELSEWHERE.range]],
  [/^type mismatch: got 'JsValue' for '([\s\S]*?)' but expected '([^'=]+?)(?: = [^']*)?'/, ([, , want]) => [`This is a JavaScript value, but ${a(want)} is needed here.`, `Say what it should be: put ${code(`.to(${want})`)} behind it.`]],
  [/^type mismatch: got '([^']+)' for '([\s\S]*?)' but expected '([^']+)'/, ([, got, expr, want]) => [`${code(short(expr, 50))} is ${a(got)}, but ${a(want)} is needed here.`, convert(got, want, expr)]],
  [/^type mismatch[\s\S]*?Expression: ([\s\S]*?)(?=\n\s*\[1\]|\n\s*\n|\s*$(?![\s\S]))([\s\S]*?)(?:\n\s*Expected one of|$(?![\s\S]))/, ([, whole, rest]) => {
    const expr = whole.replace(/\s+/g, ' ');
    const args = [...rest.matchAll(/^\s*\[\d+\] ([^\n]*)$/gm)].map((m) => { const [name, ...type] = split(m[1], ': '); return [name.trim(), type.join(': ').trim()]; });
    const call = /^([\w.`'=+\-*/<>&$@!%^~|\[\]]+)\s*[( ]/.exec(expr)?.[1] ?? expr;
    const types = args.map(([, t]) => describeType(t)).join(' and ');
    const op = /^[^\w`]+$/.test(call) || / (&|\+|-|\*|\/|==|<|>|<=|>=|in|and|or|div|mod) /.test(expr);
    if (/ & /.test(expr)) return ['Only texts can be joined with `&`.', `Put ${code('$')} in front of the part that is not a text: ${code('"Total: " & $total')}.`];
    const named = args.find(([name, t]) => /^\w+$/.test(name) && /^(proc|template|macro|iterator)\b/.test(t));
    if (named) return [`${code(named[0])} is a proc here, not a value.`, `If you mean a variable of your own, it is missing: ${code(`var ${named[0]} = ...`)}. To call the proc, add brackets: ${code(`${named[0]}(...)`)}.`];
    if (op && args.some(([, t]) => t === 'JsValue')) { const [js] = args.find(([, t]) => t === 'JsValue'); return ['Nim cannot calculate with a JavaScript value.', `Say what it is first: ${code(`${short(js, 30)}.to(int)`)}, or ${code('.to(float)')}, ${code('.to(string)')}.`]; }
    return [op ? `${code(short(expr))} does not work for ${types || 'these values'}.` : `${code(short(call, 40))} cannot be called with ${types || 'nothing'}.`, 'Check the order and the kinds of the values. The full message below lists what would fit.'];
  }],
  [/^expression '([\s\S]*?)' is of type '([^']+)' and has to be used \(or discarded\)/, ([, expr, type]) => [`The result of ${code(short(expr, 50))} (${a(type)}) is not used.`, `Use it, for example ${code(`let x = ${short(expr, 30)}`)}, or write ${code('discard')} in front to throw it away.`]],
  [/^'([^']+)' cannot be assigned to/, ([, name]) => [`${code(name)} cannot be changed.`, /\./.test(name)
    ? `It is part of something that never changes. An item of a loop is a copy: make its type a ${code('ref object')} to change it there. Something made with ${code('let')} needs ${code('var')}.`
    : `It was made with ${code('let')} or is a parameter. Make it with ${code('var')} if it should change.`]],
  [/^'([^']+)' is of type <(var|lent) [\s\S]*?> which cannot be captured/, ([, name]) => [`${code(name)} cannot be used in code that runs later.`, `It may be gone by then. Make a copy first, ${code(`let mine = ${name}`)}, and use the copy.`]],
  [/^illegal capture '([^']+)'/, ([, name]) => [`${code(name)} cannot be used in code that runs later.`, `Make a copy first, ${code(`let mine = ${name}`)}, and use the copy.`]],
  [/^internal error: yield in expr not lowered/, () => [`${code('await')} cannot wait in this place.`, `Give it a line of its own: ${code('let answer = await ...')}, and use the variable.`]],
  [/^redefinition of '([^']+)'/, ([, name]) => [`${code(name)} exists already.`, `To give it a new value, leave out ${code('var')} or ${code('let')}: ${code(`${name} = ...`)}`]],
  [/^invalid indentation/, () => ['The indentation is not right here.', 'Lines that belong together start at the same column. After a line that ends with a colon (or =), the next one is indented.']],
  [/^expected: '\)', but got: '='/, () => ['An assignment inside brackets needs brackets of its own.', `Write ${code('on_click = (name = "new")')}.`]],
  [/^expected: '([^']+)', but got: '([^']*)'/, ([, want, got]) => [`${code(want)} is missing${got ? ` before ${code(short(got.replace(/^keyword /, ''), 20))}` : ''}.`, want === ')' || want === ']' ? 'Count the brackets on this line and the one before.' : 'Look at the end of the line before, too.']],
  [/^expression expected, but found '([^']*)'/, ([, got]) => [`Something is missing before ${code(got.replace(/^keyword /, ''))}.`, got === 'keyword div' ? `${code('div')} is Nim's whole-number division. Write ${code('Div')} for the tag, or ${code('html.div(...)')}.` : 'A value or a line of code should stand here.']],
  [/^identifier expected, but got '([^']*)'/, ([, got]) => [`A name is expected here, not ${code(got)}.`, /^keyword /.test(got) ? `${code(got.slice(8))} is a word of the Nim language. Choose another name.` : 'Check the characters just before.']],
  [/^closing " expected/, () => ['A text does not end.', 'Put a quotation mark at its end. Texts over several lines need three: """..."""']],
  [/^closing """ expected/, () => ['A long text does not end.', 'Close it with three quotation marks: """']],
  [/^tabs are not allowed/, () => ['There is a tab character in the indentation.', 'Nim wants spaces. Most editors can turn tabs into spaces.']],
  [/^missing closing ' for character literal/, () => ['Texts need double quotation marks.', `Write ${code('"text"')}, not ${code("'text'")}. Single marks are for one character: ${code("'a'")}.`]],
  [/^invalid character literal/, () => ['Texts need double quotation marks.', `Write ${code('"text"')}, not ${code("'text'")}. Single marks are for one character: ${code("'a'")}.`]],
  [/^await only works in async code/, () => [`${code('await')} only works in code that may wait.`, `Put ${code('{.async.}')} behind the head of the proc, or write ${code('async:')} above the block.`]],
  [/^ambiguous identifier: '([^']+)'/, ([, name]) => [`${code(name)} could mean several things.`, 'Put the module in front, for example `strutils.join`.']],
  [/^implementation of '([^']+)' expected/, ([, name]) => [`${code(name)} is announced but never written.`, 'Give the proc a body after `=`.']],
  [/^cannot instantiate/, () => ['Nim cannot work out the type here.', 'Write it yourself, for example `newSeq[int]()` or `var list: seq[string]`.']],
  [/^'([^']+)' is not GC-safe/, ([, name]) => [`${code(name)} uses variables in a way that is not allowed here.`, 'Take `{.gcsafe.}` away, or pass the values as parameters.']],
  [/^type expected/, () => ['A type should stand here.', 'For example `int`, `float`, `string`, `bool` or `seq[string]`.']],
  [/^no 'return' statement|^cannot infer the type|^expression .* has no type/, () => ['Nim cannot tell what kind of value this is.', 'The code on this line gives no value. Does it call a proc that only does something?']],
];

const RUN = [
  [/^index (-?\d+) not in 0 \.\. (-?\d+)/, ([, i, max]) => [`There is no entry ${i} in the list.`, Number(max) < 0 ? 'The list is empty.' : `It has ${Number(max) + 1}, numbered 0 to ${max}.`]],
  [/^key not found: ([\s\S]*?) \[KeyError\]/, ([, key]) => [`The table has nothing under ${code(key)}.`, `Ask first with ${code(`if ${/^["\d]/.test(key) ? key : `"${key}"`} in table`)}, or use ${code('getOrDefault')}.`]],
  [/^invalid integer: "?([^"\[]*)"?/, ([, t]) => [`${code(t.trim() || '(nothing)')} is not a whole number.`, 'Someone may have typed something else. `try` and `except ValueError` can handle it, or use the `number` of the input.']],
  [/^invalid float: "?([^"\[]*)"?/, ([, t]) => [`${code(t.trim() || '(nothing)')} is not a number.`, 'Someone may have typed something else. `try` and `except ValueError` can handle it, or use the `number` of the input.']],
  [/division by zero/i, () => ['A number was divided by zero.', 'Check the divisor first.']],
  [/over- or underflow/, () => ['A number became too large.', 'An `int` in a page goes up to 2,147,483,647. Use `int64` or `float` for more.']],
  [/^value out of range: (.*?)\[/, ([, what]) => [`A number is outside the allowed range: ${what.trim()}.`, 'Check where it comes from.']],
  [/^Nothing on the page matches "([^"]+)"\.(?: Did you mean "([^"]+)"\?)?/, ([all, , guess]) => [all, guess ? '' : 'Check the id or class in the HTML. The element must exist before the code asks for it.']],
  [/cannot open: ([^\[]*)/, ([, f]) => [`The file ${code(f.trim())} is not there.`, 'A page\'s program only sees files named under `files` in the page\'s settings, and files it wrote itself.']],
  [/The server answered (\d+)/, ([, n]) => [`The server answered with error ${n}.`, n === '404' ? 'There is nothing at that address. Check the spelling of the URL.' : 'The full message is below.']],
  [/Failed to fetch|NetworkError|Load failed/, () => ['The server could not be reached.', 'Check the address and the network. Another web site must also allow your page to ask it (CORS).']],
  [/Cannot (?:read|set|call) "([^"]+)" of (undefined|null)/, ([, name, what]) => [`${code(name)} was used on a JavaScript value that is ${what}.`, 'The step before it gave nothing. Check its spelling; JavaScript names are case-sensitive.']],
  [/"([^"]+)" is not a function/, ([, name]) => [`JavaScript has no function ${code(name)} here.`, 'Check the spelling; JavaScript names are case-sensitive.']],
  [/stack overflow|called itself too deeply|call depth limit reached/, () => ['A proc keeps calling itself without an end.', 'Check the condition that should stop it. If it really has to go deeper than 2000 calls, put `define = ["nimCallDepthLimit=20000"]` into the settings.']],
];

/** Words from other languages, and how Nim says it. */
const ELSEWHERE = {
  print: 'Nim uses `echo "Hello"`.',
  def: 'Nim uses `proc name() =`.',
  None: 'Nim uses `nil`, or an `Option`.',
  True: 'Write it with a small letter: `true`.', False: 'Write it with a small letter: `false`.',
  str: 'Nim uses `$x` to turn a value into a text, and `string` for the type.',
  range: 'Nim uses `0 ..< 10` for the numbers 0 to 9.',
  pass: 'Nim uses `discard` for "do nothing".',
  self: 'Nim passes the object as the first parameter: `proc bark(self: Dog) = ...`.',
  append: 'Nim uses `list.add x`.',
  input: 'In a page, read an input element: `page["#name"].value`.',
  Div: '`Div` works inside `html` and `ui` blocks. Elsewhere write `html.div(...)`.',
};

const TYPES = { string: 'a text (string)', int: 'a whole number (int)', float: 'a number (float)', float64: 'a number (float)', bool: 'true or false (bool)', char: 'one character (char)', void: 'nothing', 'untyped': 'nothing', JsValue: 'a JavaScript value', Element: 'an element' };
const describeType = (t) => TYPES[t.replace(/^(var|lent|sink) /, '').replace(/^int literal\(.*\)$/, 'int').replace(/^float64? literal\(.*\)$/, 'float').replace(/^literal string|^string literal.*$/, 'string')] ?? code(short(t, 40));
const a = (t) => describeType(t);

function convert(got, want, expr) {
  const g = got.replace(/ literal\(.*\)$/, ''), e = /^[\w.]+$/.test(expr) ? expr : `(${short(expr, 30)})`;
  if (want === 'string') return `${code('$')} turns a value into a text: ${code(`$${e}`)}.`;
  if (g === 'string' && /^int/.test(want)) return `Turn the text into a number: ${code(`parseInt(${short(expr, 30)})`)}, with ${code('import std/strutils')}.`;
  if (g === 'string' && /^float/.test(want)) return `Turn the text into a number: ${code(`parseFloat(${short(expr, 30)})`)}, with ${code('import std/strutils')}.`;
  if (/^int/.test(g) && /^float/.test(want)) return `Write ${code(`float(${short(expr, 30)})`)}.`;
  if (/^float/.test(g) && /^int/.test(want)) return `Write ${code(`int(${short(expr, 30)})`)}, which cuts off the part after the point.`;
  if (g === 'JsValue') return `Say what it should be: ${code(`${e}.to(${want})`)}.`;
  return 'Change one of the two so that they fit.';
}

/** The name an unknown-name message is about, so the compiler can look it up. */
export function unknownName(messages) {
  const m = /undeclared (?:identifier|field|routine): '([^']+)'|attempting to call (?:undeclared )?routine: '([^']+)'/.exec(messages.join('\n'));
  return m ? (m[1] ?? m[2]).replace(/=$/, '') : null;
}

/**
 * Read the compiler's messages.
 * @returns {{title: string, hint: string, file: string|null, line: number, column: number, message: string, warnings: object[]}}
 */
export function explainCompile(messages, { modules = [], near: similar = null } = {}) {
  const text = messages.join('\n');
  const spots = [...text.matchAll(/^(\/[^\s(]+|[\w./-]+\.nim)\((\d+), (\d+)\) (Error: |Warning: )?([\s\S]*?)(?=\n(?:\/[^\s(]+|[\w./-]+\.nim)\(\d+, \d+\) |$(?![\s\S]))/gm)]
    .map((m) => ({ file: m[1], line: +m[2], column: +m[3], kind: (m[4] ?? '').replace(': ', ''), message: m[5].trim() }));
  const at = spots.findIndex((s) => s.kind === 'Error');
  const error = spots[at];
  if (!error && /call stack|too much recursion/i.test(text)) return { title: 'This program is nested too deeply for this browser.', hint: 'Split very long expressions and deeply nested blocks into procs. A newer version of the browser has more room, too.', file: null, line: 0, column: 0, message: text.replace(/^Error: /, ''), warnings: [] };
  if (!error) return { title: 'The program could not be compiled.', hint: '', file: null, line: 0, column: 0, message: text.replace(/^Error: /, ''), warnings: [] };
  // An error inside a library is about the line of the page that led there.
  let where = error;
  if (!error.file.startsWith('/app/')) for (let i = at - 1; i >= 0 && !spots[i].kind; i--) if (spots[i].file.startsWith('/app/')) { where = spots[i]; break; }
  const message = natural(error.message).replace(/\s*\[type declared in [^\]]*\]/g, '').replace(/\/nim\/lib\/(pure\/|std\/|system\/)?/g, 'std/').replace(/\/bindweb\//g, 'bindweb/');
  const candidates = [...message.matchAll(/^\s*\(\d+, \d+\): '([^']+)'/gm)].map((m) => m[1]);
  const name = unknownName([message]);
  const near = name && candidates.length ? [closest(name, candidates)].filter(Boolean) : [];
  for (const [re, say] of COMPILE) {
    const m = re.exec(message);
    if (m) { const [title, hint] = say(m, { modules, candidates: near, near: similar }); return { title, hint, file: where.file, line: where.line, column: where.column, message, warnings: [] }; }
  }
  return { title: `${message.split('\n')[0]}`, hint: '', file: where.file, line: where.line, column: where.column, message, warnings: [] };
}

/**
 * Read what a stopped program printed.
 * @returns {{title: string, hint: string, file: string|null, line: number, message: string, trace: {file: string, line: number, name: string}[]}}
 */
export function explainRun(message) {
  const trace = [...message.matchAll(/^([\w./-]+\.nim)\((\d+)\)\s+(\S+)/gm)].map((m) => ({ file: m[1], line: +m[2], name: m[3] }))
    .filter((t) => !/^(js|dom|events|tags|live|show|net|store|aio|loop|boot|bindweb_page)\.nim$/.test(t.file));
  const m = /Error: unhandled exception: ([\s\S]*?) \[(\w+)\]\s*$/.exec(message);
  const what = (m ? m[1] : /^Error: ([^\n]*)$/m.exec(message)?.[1] ?? message).trim(), type = m?.[2] ?? '';
  const last = trace[trace.length - 1];
  let title = short(what.replace(/^(Error|TypeError|ReferenceError|SyntaxError): /, ''), 200), hint = '';
  for (const [re, say] of RUN) {
    const hit = re.exec(`${what.replace(/^(Error|TypeError): /, '')} [${type}]`);
    if (hit) { [title, hint] = say(hit); break; }
  }
  return { title, hint, type, file: last ? last.file : null, line: last?.line ?? 0, column: 0, message: what + (type ? ` [${type}]` : ''), trace };
}
