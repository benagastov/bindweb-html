// cache.js - keeps compiled programs in IndexedDB. A page that did not change
// starts without the compiler, even without a network. Everything here is best
// effort: when storage is blocked, pages still work, just slower.

const DB = 'bindweb', STORE = 'programs', MAX = 40;
const wait = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

let opened = null;
function open() {
  return (opened ??= new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE).createIndex('used', 'used');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
    r.onblocked = () => no(new Error('blocked'));
  }));
}

export async function load(key) {
  try {
    const store = (await open()).transaction(STORE, 'readwrite').objectStore(STORE);
    const hit = await wait(store.get(key));
    if (hit) store.put({ ...hit, used: Date.now() }, key);
    return hit?.wasm ?? null;
  } catch { return null; }
}

export async function save(key, wasm) {
  try {
    const store = (await open()).transaction(STORE, 'readwrite').objectStore(STORE);
    await wait(store.put({ wasm, used: Date.now() }, key));
    let extra = (await wait(store.count())) - MAX;
    if (extra <= 0) return;
    const r = store.index('used').openCursor();
    r.onsuccess = () => { const c = r.result; if (c && extra-- > 0) { c.delete(); c.continue(); } };
  } catch { /* not kept */ }
}

export async function clear() {
  try { await wait((await open()).transaction(STORE, 'readwrite').objectStore(STORE).clear()); } catch { /* nothing kept */ }
}
