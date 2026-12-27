// program.js - puts the scripts of a page together into one Nim program.
//
// All scripts of a page share their variables and procs, in the order of the
// page. The program is a small generated file that includes every script and
// then connects the names used in HTML attributes. Shared by the page loader
// and the command line builder, so both make the same program.

/** The file the compiler starts with. People see it only in rare messages. */
export const MAIN = '/app/bindweb_page.nim';

/**
 * Remove the indentation that a script has only because of the HTML around it.
 * Texts in """ may start further left; those stay as they are.
 */
export function dedent(code) {
  const lines = code.replace(/\r\n?/g, '\n').split('\n');
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const indent = (l) => (l.trim() ? /^[ \t]*/.exec(l)[0].length : Infinity);
  // text[i]: which """ text line i continues, 0 for code
  let open = 0, count = 0;
  const text = lines.map((l) => {
    const now = open;
    const quotes = (now ? l : l.replace(/^[^"]*#.*$/, '')).split('"""').length - 1;
    if (quotes % 2) open = open ? 0 : ++count;
    return now;
  });
  const least = (n) => Math.min(...lines.filter((_, i) => text[i] === n).map(indent));
  const by = least(0);
  if (!by || by === Infinity) return `${lines.join('\n')}\n`;
  const fits = Array.from({ length: count + 1 }, (_, n) => n === 0 || least(n) >= by);
  return `${lines.map((l, i) => (fits[text[i]] ? l.slice(by) : l)).join('\n')}\n`;
}

const isPath = (s) => /^[\w./-]+$/.test(s);

/** Module names in `import` lines that are neither standard library nor BindWeb. */
export function localImports(source) {
  const found = new Set();
  const code = source.replace(/"""[\s\S]*?"""/g, '""').replace(/#\[[\s\S]*?\]#/g, '').replace(/#[^\n"]*$/gm, '');
  const add = (name) => {
    name = name.trim().replace(/^"|"$/g, '').replace(/\s+(as|except)\b[\s\S]*$/, '').trim();
    if (name && isPath(name) && !/^(std|bindweb|pkg)(\/|$)/.test(name)) found.add(name.replace(/^\.\//, ''));
  };
  for (const m of code.matchAll(/^(?:import|include)[ \t]+((?:[^\n]*(?:,[ \t]*\n[ \t]+|\[[^\]]*\]))*[^\n]*)/gm)) {
    m[1].replace(/([\w./-]+)\/\[([^\]]*)\]/g, (_, dir, names) => names.split(',').map((n) => `${dir}/${n.trim()}`).join(','))
      .split(',').forEach(add);
  }
  for (const m of code.matchAll(/^from[ \t]+("?[\w./-]+"?)[ \t]+import\b/gm)) add(m[1]);
  return [...found];
}

/**
 * @param {{scripts: {path: string, code: string}[], handlers?: string[],
 *   view?: string, files?: Record<string, string|Uint8Array>}} page
 * @returns {{files: Record<string, string|Uint8Array>, origin: (line: number) => object|null}}
 *   origin tells which attribute a line of the generated file came from
 */
export function assemble({ scripts, handlers = [], view = '', files = {} }) {
  const lines = ['import bindweb/boot'];
  const from = new Map();
  const names = new Set(scripts.map((s) => s.path));
  scripts.forEach((s, i) => {
    lines.push(`bwScript(${i})`);
    lines.push(`include "${s.path}"`);
  });
  if (handlers.length || view) lines.push('from bindweb/live import nil');
  handlers.forEach((code, i) => {
    from.set(lines.length + 1, { handler: i });
    lines.push(`live.bwHandler(${i}, (${code.trim().replace(/\s*\n\s*/g, '; ')}))`);
  });
  if (view) lines.push(...view.split('\n'));
  lines.push('bwReady()');
  const all = { ...files };
  for (const s of scripts) all[s.path] = s.code;
  if (names.has(MAIN)) throw new Error('A script cannot be called bindweb_page.nim.');
  all[MAIN] = lines.join('\n') + '\n';
  return { files: all, origin: (line) => from.get(line) ?? null };
}
