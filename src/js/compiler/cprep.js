// cprep.js - turns the C files Nim writes into what the C compiler (wcc) can read.
// From the BindWeb IDE's compiler (wcc-compiler/web/src/wcc/wcc-backend.js).

// Index of the `}` matching the `{` at `open`, skipping strings, chars, comments.
function matchBrace(s, open) {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (c === '"' || c === "'") { for (i++; i < s.length && s[i] !== c; i++) if (s[i] === '\\') i++; }
    else if (c === '/' && s[i + 1] === '*') { const e = s.indexOf('*/', i + 2); i = e < 0 ? s.length : e + 1; }
    else if (c === '/' && s[i + 1] === '/') { const e = s.indexOf('\n', i); i = e < 0 ? s.length : e; }
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  return -1;
}

/**
 * Nim's goto-based exceptions jump forward into blocks:
 *   `goto L; ... if (COND) { L:; body }`  and  `goto L; ... { L:; body }`.
 * wcc emits structured wasm control flow and only supports forward jumps to
 * labels in the same or an enclosing block, so both shapes are rewritten
 * into equivalent code without jumps into blocks:
 *   `if (!(COND)) goto L_skip; L: ;{ body } L_skip: ;`   and   `L: ;{ body }`.
 * @returns {{text: string, count: number}}
 */
export function hoistNimLabels(src) {
  let count = 0;
  let s = src;
  const re = /if \(([^\n{]*)\) \{(\s*)([A-Za-z_]\w*):;/g;
  let m;
  while ((m = re.exec(s))) {
    const open = m.index + m[0].indexOf('{');
    const close = matchBrace(s, open);
    if (close < 0 || /^\s*else\b/.test(s.slice(close + 1, close + 20))) continue;
    const [, cond, ws, label] = m;
    const head = `if (!(${cond})) goto ${label}_skip; ${label}: ;{${ws}`;
    s = s.slice(0, m.index) + head + s.slice(m.index + m[0].length, close + 1) + ` ${label}_skip: ;` + s.slice(close + 1);
    re.lastIndex = m.index + head.length;
    count++;
  }
  // Only standalone blocks (after `;`, `{` or `}`), never an if/else/loop body.
  s = s.replace(/([;{}]\s*)\{(\s*)([A-Za-z_]\w*):\s*;/g, (_, pre, ws, l) => (count++, `${pre}${l}: ;{${ws}`));
  return { text: s, count };
}

/**
 * Nim's {.computedGoto.} uses GCC's labels-as-values:
 *   static void* T[N] = {&&L0, &&L1, ...};   (block locals)
 *   ...; goto *T[e0];
 *   { decls; L0: body0; goto *T[e1]; }
 *   { decls; L1: body1; goto *T[e2]; } ...
 * wcc has no label addresses; the same control flow as standard C:
 *   int T_cg = 0; ...; T_cg = (e0); while (1) { switch (T_cg) {
 *   case 0: { decls; body0; { T_cg = (e1); continue; } } ... } }
 * Leaving the loop (Nim `break`/`return`) is a forward goto to a label after
 * it, which wcc supports.
 * @returns {{text: string, count: number}}
 */
export function rewriteComputedGoto(src) {
  let s = src, count = 0;
  const declRe = /static void\* (\w+)\[(\d+)\] = \{((?:&&\w+, )*&&\w+)\};/g;
  let m;
  while ((m = declRe.exec(s))) {
    const [decl, table] = m;
    const labels = m[3].split(', ').map((x) => x.slice(2));
    const index = new Map(labels.map((l, i) => [l, i]));
    const cg = `${table}_cg`;
    const gotoRe = new RegExp(`goto \\*${table}\\[(.*?)\\];`, 'g');
    // 1. the table becomes the state variable
    s = s.slice(0, m.index) + `int ${cg} = 0;` + s.slice(m.index + decl.length);
    // 2. the first dispatch opens the loop
    gotoRe.lastIndex = m.index;
    const first = gotoRe.exec(s);
    if (!first) throw new Error(`computed goto: no dispatch for ${table}`);
    const open = `${cg} = (${first[1]}); while (1) { switch (${cg}) {`;
    s = s.slice(0, first.index) + open + s.slice(first.index + first[0].length);
    // 3. each following block holding table labels becomes a case
    let p = first.index + open.length;
    for (;;) {
      const ws = /^\s*/.exec(s.slice(p))[0].length;
      const start = p + ws;
      if (s[start] !== '{') break;
      const end = matchBrace(s, start);
      if (end < 0) break;
      let block = s.slice(start, end + 1);
      const cases = [];
      block = block.replace(/^[ \t]*(\w+):\n/gm, (line, label) => {
        if (!index.has(label)) return line;
        cases.push(index.get(label));
        return '';
      });
      if (!cases.length) break;
      block = block.replace(gotoRe, (_, e) => `{ ${cg} = (${e}); continue; }`);
      const repl = `${cases.map((c) => `case ${c}:`).join(' ')} ${block}`;
      s = s.slice(0, start) + repl + s.slice(end + 1);
      p = start + repl.length;
    }
    s = s.slice(0, p) + ' } }' + s.slice(p);
    declRe.lastIndex = m.index;
    count++;
  }
  return { text: s, count };
}

/** Lines at the top of each Nim file that our own prologue replaces. */
function stripNimPrologue(c) {
  return c.split('\n')
    .filter((l) => !/^#include\s+["<](?:\/lib\/)?nimbase\.h[">]\s*$/.test(l))
    .filter((l) => !/^#define NIM_INTBITS/.test(l))
    .filter((l) => !/^#define NIM_EmulateOverflowChecks/.test(l))
    .filter((l) => !/^#undef (LANGUAGE_C|MIPSEB|MIPSEL|PPC|R3000|R4000|i386|linux|mips|near|far|powerpc|unix)\s*$/.test(l))
    .join('\n');
}

/** Nim's main has three parameters, the C start code calls it with two. */
function fixNimMain(c) {
  return c.replace(/int main\(int (\w+), char\*\* (\w+), char\*\* (\w+)\) \{/,
    'int main(int $1, char** $2) {\n\tchar** $3 = (char**)0;');
}

/** Whether a Nim C file has anything in it besides the standard header. */
export function isEmptyUnit(code) { return code.length < 600 && !/[{=]/.test(code.replace(/^#.*$/gm, '')); }

/**
 * One translation unit for wcc.
 * @param {string} prologue toolchain/wcc/prologue.h
 * @param {string} nimbase toolchain/nim/nimbase.h
 */
export function prepareUnit(raw, prologue, nimbase) {
  // Nim says so when it defines its overflow checks itself.
  const emulate = /^#define NIM_EmulateOverflowChecks/m.test(raw);
  const { text } = hoistNimLabels(rewriteComputedGoto(fixNimMain(stripNimPrologue(raw))).text);
  return `${prologue}\n${emulate ? '#define NIM_EmulateOverflowChecks\n' : ''}${nimbase}\n${text}\n`;
}

/** WASI has no signals. */
export const RAISE_STUB = '__attribute__((weak)) int raise(int sig) { (void)sig; return 0; }\n';
