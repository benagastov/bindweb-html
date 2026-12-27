// Reads WebAssembly object files made by LLVM and rewrites them the way the
// page's own linker (wcc) expects them.

const dec = new TextDecoder();
export const leb = (n) => { const o = []; do { let c = n & 127; n >>>= 7; if (n) c |= 128; o.push(c); } while (n); return o; };
function reader(b, p = 0) {
  return {
    get p() { return p; }, set p(v) { p = v; },
    byte: () => b[p++],
    u32() { let r = 0, s = 0, c; do { c = b[p++]; r |= (c & 127) << s; s += 7; } while (c & 128); return r >>> 0; },
    i32() { let r = 0, s = 0, c; do { c = b[p++]; r |= (c & 127) << s; s += 7; } while (c & 128); return s < 32 && c & 64 ? r | (-1 << s) : r; },
    str() { const n = this.u32(); p += n; return dec.decode(b.subarray(p - n, p)); },
  };
}

/**
 * @param {Set<string>} [absent] data names that stand for address 0
 * @returns {{data: Uint8Array, defines: string[], needs: string[]}}
 */
export function convert(bytes, absent = new Set()) {
  const r = reader(bytes, 8);
  const sections = [];
  while (r.p < bytes.length) {
    const id = r.byte(), size = r.u32(), start = r.p;
    let name = '', body = start;
    if (id === 0) { const n = reader(bytes, start); name = n.str(); body = n.p; }
    sections.push({ id, name, start, body, end: start + size });
    r.p = start + size;
  }
  const imports = [];                      // names of imported functions, by function index
  for (const s of sections.filter((x) => x.id === 2)) {
    const q = reader(bytes, s.start);
    for (let n = q.u32(); n > 0; n--) {
      q.str(); const name = q.str(), kind = q.byte();
      if (kind === 0) { q.u32(); imports.push(name); } else if (kind === 1) { q.byte(); const f = q.byte(); q.u32(); if (f & 1) q.u32(); } else if (kind === 2) { const f = q.byte(); q.u32(); if (f & 1) q.u32(); } else if (kind === 3) { q.byte(); q.byte(); } else { q.byte(); q.u32(); }
    }
  }
  // The symbol table: what this file offers and what it asks for.
  const defines = [], needs = [];
  const linking = sections.find((s) => s.name === 'linking');
  const keep = [];
  const place = [];                        // a symbol's number -> its new number
  let starters = null;
  if (linking) {
    const q = reader(bytes, linking.body);
    keep.push(...leb('linking'.length), ...new TextEncoder().encode('linking'), ...leb(q.u32()));
    while (q.p < linking.end) {
      const kind = q.byte(), size = q.u32(), from = q.p;
      let part = bytes.subarray(from, from + size);
      if (kind === 8) {
        const entries = [];
        for (let n = q.u32(); n > 0; n--) {
          const at = q.p, what = q.byte(), flags = q.u32(), missing = flags & 0x10, local = (flags & 3) === 2;
          let name = '';
          if (what === 0 || what === 2 || what === 4 || what === 5) { const i = q.u32(); name = !missing || flags & 0x40 ? q.str() : imports[i] ?? ''; } else if (what === 1) { name = q.str(); if (!missing) { q.u32(); q.u32(); q.u32(); } } else q.u32();
          const drop = what === 3 || (what === 1 && missing && absent.has(name));
          if (!local && !drop && name && what !== 2 && what !== 5) (missing ? needs : defines).push(name);
          entries.push({ what, drop, bytes: bytes.subarray(at, q.p) });
        }
        // wcc counts functions apart from other symbols, so they come first.
        const order = [...entries.keys()].filter((i) => !entries[i].drop).sort((x, y) => (entries[x].what === 0 ? 0 : 1) - (entries[y].what === 0 ? 0 : 1) || x - y);
        order.forEach((old, now) => { place[old] = now; });
        part = Uint8Array.from([...leb(order.length), ...order.flatMap((i) => [...entries[i].bytes])]);
      }
      if (kind === 6) { starters = Array.from({ length: q.u32() }, () => [q.u32(), q.u32()]); q.p = from + size; continue; }
      // Newer LLVM versions add parts that wcc does not know.
      if (kind <= 8 && kind !== 7) keep.push(kind, ...leb(part.length), ...part);
      q.p = from + size;
    }
  }
  if (starters) {                          // [importance, symbol] of functions to run first
    const part = [...leb(starters.length), ...starters.flatMap(([order, i]) => [...leb(order), ...leb(place[i])])];
    keep.push(6, ...leb(part.length), ...part);
  }
  // The symbols have new numbers, so everything that refers to them changes too.
  const WITH_ADDEND = new Set([3, 4, 5, 8, 9, 11, 14, 15, 16, 17, 21, 22, 23]), TYPE_INDEX = 6;
  const sleb = (n) => { const o = []; for (;;) { const c = n & 127; n >>= 7; if ((n === 0 && !(c & 64)) || (n === -1 && c & 64)) { o.push(c); return o; } o.push(c | 128); } };
  const relocations = new Map();
  for (const s of sections.filter((x) => x.name.startsWith('reloc.'))) {
    const z = reader(bytes, s.body), target = z.u32(), list = [];
    for (let n = z.u32(); n > 0; n--) {
      const type = z.byte(), offset = z.u32(), index = z.u32();
      const addend = WITH_ADDEND.has(type) ? z.i32() : null, now = type === TYPE_INDEX ? index : place[index];
      if (now != null) list.push({ type, offset, index: now, addend });
    }
    relocations.set(s, { target, list });
  }
  // Function addresses: LLVM writes function numbers into the table, wcc wants
  // the numbers of the symbols that the code refers to.
  const elem = sections.find((s) => s.id === 9);
  let elemBytes = null;
  if (elem) {
    const q = reader(bytes, elem.start);
    if (q.u32() !== 1 || q.u32() !== 0) throw new Error('unexpected function table');
    q.byte(); const first = q.i32(); q.byte();
    const list = Array.from({ length: q.u32() }, () => q.u32());
    for (const { target, list: all } of relocations.values()) {
      for (const { type, offset, index: symbol } of all) {
        if (type !== 1 && type !== 2) continue;
        const at = sections[target].start + offset;
        const index = type === 1 ? reader(bytes, at).i32() : new DataView(bytes.buffer, bytes.byteOffset).getUint32(at, true);
        if (index - first >= 0 && index - first < list.length) list[index - first] = symbol;
      }
    }
    const body = [...leb(1), 0, 0x41, ...leb(first), 0x0b, ...leb(list.length), ...list.flatMap(leb)];
    elemBytes = Uint8Array.from([9, ...leb(body.length), ...body]);
  }
  const out = [bytes.subarray(0, 8)];
  let index = 0;
  for (const s of sections) {
    // Relocation sections name their target by position, so nothing may move.
    if (s.name === 'producers' || s.name === 'target_features' || s.name === '.debug') { index++; continue; }
    if (s === linking) out.push(Uint8Array.from([0, ...leb(keep.length), ...keep]));
    else if (s === elem) out.push(elemBytes);
    else if (relocations.has(s)) {
      const { target, list } = relocations.get(s), name = new TextEncoder().encode(s.name);
      const body = [...leb(name.length), ...name, ...leb(target), ...leb(list.length), ...list.flatMap((r) => [r.type, ...leb(r.offset), ...leb(r.index), ...(r.addend === null ? [] : sleb(r.addend))])];
      out.push(Uint8Array.from([0, ...leb(body.length), ...body]));
    }
    else { const size = leb(s.end - s.start); out.push(Uint8Array.from([s.id, ...size]), bytes.subarray(s.start, s.end)); }
    index++;
  }
  return { data: new Uint8Array(Buffer.concat(out)), defines, needs };
}

/** The members of an archive (System V or GNU format): [name, bytes]. Names can repeat. */
export function readArchive(bytes) {
  const files = []; let names = '';
  for (let at = 8; at + 60 <= bytes.length;) {
    const head = dec.decode(bytes.subarray(at, at + 60)), size = parseInt(head.slice(48, 58), 10), data = bytes.subarray(at + 60, at + 60 + size);
    let name = head.slice(0, 16).trim();
    if (name === '//') names = dec.decode(data);
    else if (name !== '/' && name !== '/SYM64/') {
      if (/^\/\d+$/.test(name)) { const from = parseInt(name.slice(1), 10); name = names.slice(from, names.indexOf('\n', from)); }
      files.push([name.replace(/\/$/, ''), data]);
    }
    at += 60 + size + (size % 2);
  }
  return files;
}

/** An archive with an index of names, which the linker uses to pick files. */
export function writeArchive(objects) {
  const head = (name, size) => Buffer.from(`${name.padEnd(16)}${'0'.padEnd(12)}${'0'.padEnd(6)}${'0'.padEnd(6)}${'644'.padEnd(8)}${String(size).padEnd(10)}\`\n`);
  const even = (b) => (b.length % 2 ? Buffer.concat([b, Buffer.from('\n')]) : Buffer.from(b));
  const all = objects.flatMap((o) => o.defines.map((n) => [n, o]));
  const index = even(Buffer.concat([Buffer.alloc(4 + 4 * all.length), Buffer.from(all.map(([n]) => `${n}\0`).join(''))]));
  let at = 8 + 60 + index.length;
  const place = new Map();
  for (const o of objects) { place.set(o, at); at += 60 + even(o.data).length; }
  index.writeUInt32BE(all.length, 0);
  all.forEach(([, o], i) => index.writeUInt32BE(place.get(o), 4 + 4 * i));
  return Buffer.concat([Buffer.from('!<arch>\n'), head('/', index.length), index,
    ...objects.flatMap((o, i) => [head(`${o.name.length < 15 ? o.name : `${i}.o`}/`, o.data.length), even(o.data)])]);
}
