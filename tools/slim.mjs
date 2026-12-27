// Makes a Nim source file smaller without changing its code or its line
// numbers: documentation comments become empty lines. The compiler would read,
// keep and copy them for nothing, and they are most of the library's download.

/** @param {string} source */
export function slim(source) {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const indent = (l) => l.length - l.trimStart().length;
  let quoted = false;                      // inside a """ string
  let open = 0;                            // depth of ##[ ]## and #[ ]#
  const out = lines.slice();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], t = line.trimStart();
    if (open) {
      open += (line.match(/#\[/g) || []).length - (line.match(/\]#/g) || []).length;
      if (open <= 0) { open = 0; const rest = line.slice(line.lastIndexOf(']#') + 2).replace(/^#/, ''); out[i] = rest.trim() ? ' '.repeat(indent(line)) + rest.trimStart() : ''; } else out[i] = '';
      continue;
    }
    const quotes = (line.match(/"""/g) || []).length;
    if (quoted) { if (quotes % 2) quoted = false; continue; }
    if (t.startsWith('##[') || t.startsWith('#[')) {
      open = (line.match(/#\[/g) || []).length - (line.match(/\]#/g) || []).length;
      if (open > 0 && !needed(i)) out[i] = '';
      else if (open <= 0 && /\]##?\s*$/.test(line) && !needed(i)) out[i] = '';
      open = Math.max(open, 0);
      continue;
    }
    if (t.startsWith('##')) { if (!needed(i)) out[i] = ''; continue; }
    if (t.startsWith('#') && !t.startsWith('#!') && !t.startsWith('#?')) { out[i] = ''; continue; }
    if (quotes % 2) quoted = true;
  }
  return out.map((l) => l.trimEnd()).join('\n').replace(/\n+$/, '\n');

  // A comment can be all there is in a body: `proc x() = ## later`.
  function needed(i) {
    let before = i - 1;
    while (before >= 0 && !out[before].trim()) before--;
    if (before < 0) return false;
    const opens = /(=|:|\bobject|\benum|\btuple|\belse|\btry|\bconcept|\btype|\bconst|\bvar|\blet)\s*(#.*)?$/.test(out[before]);
    if (!opens) return false;
    let after = i + 1;
    while (after < lines.length && (!lines[after].trim() || lines[after].trimStart().startsWith('#'))) after++;
    return after >= lines.length || indent(lines[after]) <= indent(out[before]);
  }
}
