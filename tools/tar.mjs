// A tar writer with the same bytes for the same files, every time.
const enc = new TextEncoder();
export function tar(entries) {
  const parts = [];
  for (const [path, data] of [...entries].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const head = new Uint8Array(512);
    let name = path, prefix = '';
    if (enc.encode(name).length > 100) {
      const cut = path.lastIndexOf('/', 154); prefix = path.slice(0, cut); name = path.slice(cut + 1);
      if (name.length > 100 || cut < 0) throw new Error(`path too long for tar: ${path}`);
    }
    const put = (at, s) => head.set(enc.encode(s), at);
    put(0, name); put(100, '0000644\0'); put(108, '0000000\0'); put(116, '0000000\0');
    put(124, data.length.toString(8).padStart(11, '0') + '\0'); put(136, '00000000000\0');
    put(148, '        '); put(156, '0'); put(257, 'ustar\0' + '00'); put(345, prefix);
    let sum = 0; for (const b of head) sum += b;
    put(148, sum.toString(8).padStart(6, '0') + '\0 ');
    parts.push(head, data);
    if (data.length % 512) parts.push(new Uint8Array(512 - (data.length % 512)));
  }
  parts.push(new Uint8Array(1024));
  return Buffer.concat(parts);
}
