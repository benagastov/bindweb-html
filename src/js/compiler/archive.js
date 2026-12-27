// archive.js - the toolchain's packs: tar files, compressed with gzip.

const decoder = new TextDecoder();

/** Decompress if the bytes are gzip. Some servers already did it for us. */
/** Without a Blob in between: Safari cannot read those in pages opened from a file. */
async function through(stream, bytes) {
  const writer = stream.writable.getWriter();
  writer.write(bytes).catch(() => {}); writer.close().catch(() => {});     // problems show up on the reading side
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}
/** Decompress if the bytes are gzip. Some servers already did it for us. */
export async function gunzip(bytes) {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  if (typeof DecompressionStream !== 'function') throw new Error('This browser is too old for BindWeb (it has no DecompressionStream).');
  return through(new DecompressionStream('gzip'), bytes);
}
export const gzip = (bytes) => through(new CompressionStream('gzip'), bytes);

/** The files of a tar archive: Map from path to bytes (views, not copies). */
export function untar(bytes) {
  const files = new Map();
  const field = (at, n) => { let e = at; while (e < at + n && bytes[e]) e++; return decoder.decode(bytes.subarray(at, e)); };
  for (let at = 0; at + 512 <= bytes.length && bytes[at];) {
    const size = parseInt(field(at + 124, 12), 8) || 0;
    const prefix = field(at + 345, 155), name = field(at, 100);
    if (bytes[at + 156] === 0x30 || bytes[at + 156] === 0) files.set(prefix ? `${prefix}/${name}` : name, bytes.subarray(at + 512, at + 512 + size));
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}
