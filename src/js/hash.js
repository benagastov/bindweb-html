// hash.js - tells whether two things are the same. Not for secrets.

/** A 106-bit fingerprint of a text or of bytes (two rounds of cyrb53). Works on http pages, where crypto.subtle does not. */
export function fingerprint(text) {
  const code = typeof text === 'string' ? (i) => text.charCodeAt(i) : (i) => text[i];
  const round = (seed) => {
    let a = 0xdeadbeef ^ seed, b = 0x41c6ce57 ^ seed;
    for (let i = 0; i < text.length; i++) {
      const c = code(i);
      a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  };
  return `${round(0)}-${round(0x9e3779b9)}-${text.length.toString(36)}`;
}
