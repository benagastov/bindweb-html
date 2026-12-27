// wasi.js - the small operating system a Nim program sees inside a page:
// output, input, clock, random numbers and a file system in memory.
//
// Only what the C library calls is here (WASI preview 1). Files live in a Map
// from absolute path to bytes; folders exist because files are in them.

const OK = 0, EBADF = 8, EEXIST = 20, EINVAL = 28, EISDIR = 31, ENOENT = 44, ENOTDIR = 54, ENOTSUP = 58;
const CHAR = 2, DIR = 3, FILE = 4;
const decoder = new TextDecoder(), encoder = new TextEncoder();

/** Thrown when the program ends (exit). Code 0 is a normal end. */
export class ProcExit extends Error {
  constructor(code) { super(`exit ${code}`); this.code = code; }
}

export function normalPath(path) {
  const out = [];
  for (const part of String(path).split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') out.pop(); else out.push(part);
  }
  return '/' + out.join('/');
}

/** Files in memory. `base` is shared and never changed by the program. */
export class MemFiles {
  constructor(base = new Map()) {
    this.files = new Map();
    this.dirs = new Set(['/', '/tmp']);
    for (const [path, data] of base) this.write(path, data);
  }
  parents(path) { for (let i = path.lastIndexOf('/'); i > 0; i = path.lastIndexOf('/', i - 1)) this.dirs.add(path.slice(0, i)); }
  write(path, data) {
    path = normalPath(path);
    const bytes = typeof data === 'string' ? encoder.encode(data) : new Uint8Array(data);
    this.files.set(path, { buf: bytes, size: bytes.length });
    this.parents(path);
  }
  /** A file whose bytes belong to someone else: copied when the program writes to it. */
  share(path, data) { this.files.set(path, { buf: data, size: data.length, shared: true }); this.parents(path); }
  read(path) { const f = this.files.get(normalPath(path)); return f ? f.buf.slice(0, f.size) : null; }
  /** What is directly in a folder: [name, isFolder], or null when there is no such folder. */
  entries(dir) {
    const at = normalPath(dir), start = at === '/' ? '/' : `${at}/`;
    if (!this.dirs.has(at)) return null;
    const below = (list) => [...list].filter((p) => p !== at && p.startsWith(start) && !p.slice(start.length).includes('/')).map((p) => p.slice(start.length)).sort();
    return [...below(this.dirs).map((n) => [n, true]), ...below(this.files.keys()).map((n) => [n, false])];
  }
  list(dir = '/') {
    const at = normalPath(dir); const start = at === '/' ? '/' : at + '/';
    return [...this.files.keys()].filter((p) => p.startsWith(start)).sort();
  }
}

export function createWasi({ onOutput = () => {}, files = null, read = null, args = ['app'], env = {} } = {}) {
  const fs = files instanceof MemFiles ? files : new MemFiles(files ?? undefined);
  let memory = null;
  const u8 = () => new Uint8Array(memory.buffer);
  const dv = () => new DataView(memory.buffer);
  const str = (p, n) => decoder.decode(u8().subarray(p, p + n));
  const out = { 1: new TextDecoder(), 2: new TextDecoder() };
  let input = new Uint8Array(0);

  const fds = new Map([[0, { kind: 'in' }], [1, { kind: 'out' }], [2, { kind: 'out' }],
    [3, { kind: 'dir', path: '/', name: '/' }], [4, { kind: 'dir', path: '/', name: '.' }]]);
  let next = 5;
  const at = (fd, p, n) => {
    const d = fds.get(fd);
    if (!d || d.kind !== 'dir') return null;
    const s = str(p, n);
    return normalPath(s.startsWith('/') ? s : `${d.path}/${s}`);
  };
  const stat = (p, type, size) => {
    const v = dv();
    for (let i = 0; i < 64; i += 8) v.setBigUint64(p + i, 0n, true);
    v.setUint8(p + 16, type); v.setBigUint64(p + 24, 1n, true); v.setBigUint64(p + 32, BigInt(size), true);
    return OK;
  };
  const vectors = (p, n) => {
    const v = dv(), list = [];
    for (let i = 0; i < n; i++) list.push([v.getUint32(p + i * 8, true), v.getUint32(p + i * 8 + 4, true)]);
    return list;
  };
  const list = (items) => ({
    sizes(countAt, bytesAt) {
      dv().setUint32(countAt, items.length, true);
      dv().setUint32(bytesAt, items.reduce((n, s) => n + encoder.encode(s).length + 1, 0), true);
      return OK;
    },
    fill(ptrs, buf) {
      items.forEach((s, i) => { dv().setUint32(ptrs + i * 4, buf, true); const b = encoder.encode(s + '\0'); u8().set(b, buf); buf += b.length; });
      return OK;
    },
  });
  const argv = list(args), envs = list(Object.entries(env).map(([k, v]) => `${k}=${v}`));

  const imports = {
    proc_exit(code) { throw new ProcExit(code); },
    args_sizes_get: argv.sizes, args_get: argv.fill,
    environ_sizes_get: envs.sizes, environ_get: envs.fill,
    clock_time_get(id, _precision, p) {
      const ns = id === 0 ? BigInt(Date.now()) * 1000000n : BigInt(Math.round(performance.now() * 1e6));
      dv().setBigUint64(p, ns, true); return OK;
    },
    clock_res_get(_id, p) { dv().setBigUint64(p, 1000000n, true); return OK; },
    random_get(p, n) {
      const b = u8().subarray(p, p + n);
      for (let i = 0; i < n; i += 65536) globalThis.crypto.getRandomValues(b.subarray(i, Math.min(i + 65536, n)));
      return OK;
    },
    sched_yield() { return OK; },
    poll_oneoff(_in, _out, _n, p) { dv().setUint32(p, 0, true); return OK; },

    fd_write(fd, p, n, writtenAt) {
      const d = fds.get(fd);
      if (!d) return EBADF;
      let total = 0;
      for (const [ptr, len] of vectors(p, n)) {
        const chunk = u8().subarray(ptr, ptr + len);
        if (d.kind === 'out') { if (len) onOutput(out[fd].decode(chunk, { stream: true }), fd === 2 ? 'stderr' : 'stdout'); }
        else if (d.kind === 'file') {
          const f = d.file;
          if (f.shared) { f.buf = f.buf.slice(); f.shared = false; }
          if (d.append) d.pos = f.size;
          if (d.pos + len > f.buf.length) { const b = new Uint8Array(Math.max(d.pos + len, f.buf.length * 2, 256)); b.set(f.buf.subarray(0, f.size)); f.buf = b; }
          f.buf.set(chunk, d.pos); d.pos += len; f.size = Math.max(f.size, d.pos);
        } else return EISDIR;
        total += len;
      }
      dv().setUint32(writtenAt, total, true);
      return OK;
    },
    fd_read(fd, p, n, readAt) {
      const d = fds.get(fd);
      if (!d) return EBADF;
      if (d.kind === 'dir') return EISDIR;
      let total = 0;
      if (d.kind === 'in' && !input.length && read) {
        const line = read();
        if (line != null) input = encoder.encode(line + '\n');
      }
      for (const [ptr, len] of vectors(p, n)) {
        let chunk;
        if (d.kind === 'file') { chunk = d.file.buf.subarray(d.pos, Math.min(d.pos + len, d.file.size)); d.pos += chunk.length; }
        else { chunk = input.subarray(0, len); input = input.slice(chunk.length); }
        u8().set(chunk, ptr);
        total += chunk.length;
        if (chunk.length < len) break;
      }
      dv().setUint32(readAt, total, true);
      return OK;
    },
    fd_close(fd) { if (fd > 4) fds.delete(fd); return OK; },
    fd_seek(fd, offset, whence, p) {
      const d = fds.get(fd);
      if (!d || d.kind !== 'file') return EBADF;
      const pos = (whence === 0 ? 0 : whence === 1 ? d.pos : d.file.size) + Number(offset);
      if (pos < 0) return EINVAL;
      d.pos = pos; dv().setBigUint64(p, BigInt(pos), true); return OK;
    },
    fd_filestat_get(fd, p) {
      const d = fds.get(fd);
      if (!d) return EBADF;
      return d.kind === 'dir' ? stat(p, DIR, 0) : d.kind === 'file' ? stat(p, FILE, d.file.size) : stat(p, CHAR, 0);
    },
    fd_fdstat_get(fd, p) {
      const d = fds.get(fd);
      if (!d) return EBADF;
      const v = dv();
      v.setUint8(p, d.kind === 'dir' ? DIR : d.kind === 'file' ? FILE : CHAR); v.setUint8(p + 1, 0);
      v.setUint16(p + 2, 0, true); v.setBigUint64(p + 8, 0xffffffffffffffffn, true); v.setBigUint64(p + 16, 0xffffffffffffffffn, true);
      return OK;
    },
    fd_readdir(fd, p, size, cookie, usedAt) {
      const d = fds.get(fd);
      if (!d || d.kind !== 'dir') return EBADF;
      const list = [['.', true], ['..', true], ...fs.entries(d.path) ?? []];
      let at = 0;
      for (let i = Number(cookie); i < list.length && at < size; i++) {
        const name = encoder.encode(list[i][0]), entry = new Uint8Array(24 + name.length), v = new DataView(entry.buffer);
        v.setBigUint64(0, BigInt(i + 1), true); v.setBigUint64(8, BigInt(i + 1), true); v.setUint32(16, name.length, true); v.setUint8(20, list[i][1] ? 4 : 8);   // DT_DIR and DT_REG, as Nim knows them
        entry.set(name, 24);
        const part = entry.subarray(0, size - at);     // a cut entry tells the program to ask again
        u8().set(part, p + at); at += part.length;
      }
      dv().setUint32(usedAt, at, true); return OK;
    },
    fd_tell(fd, p) {
      const d = fds.get(fd);
      if (!d || d.kind !== 'file') return EBADF;
      dv().setBigUint64(p, BigInt(d.pos), true); return OK;
    },
    fd_filestat_set_size(fd, size) {
      const d = fds.get(fd);
      if (!d || d.kind !== 'file') return EBADF;
      const buf = new Uint8Array(Number(size)); buf.set(d.file.buf.subarray(0, Math.min(buf.length, d.file.size)));
      d.file.buf = buf; d.file.size = buf.length; d.file.shared = false; return OK;
    },
    fd_filestat_set_times() { return OK; },
    path_filestat_set_times() { return OK; },
    path_readlink(dir, p, n, buf, size, usedAt) {      // there is one link: the program itself
      if (at(dir, p, n) !== '/proc/self/exe') return EINVAL;
      const b = encoder.encode('/app').subarray(0, size);
      u8().set(b, buf); dv().setUint32(usedAt, b.length, true); return OK;
    },
    path_symlink() { return ENOTSUP; },
    path_link() { return ENOTSUP; },
    fd_fdstat_set_flags() { return OK; },
    fd_sync() { return OK; },
    fd_datasync() { return OK; },
    fd_prestat_get(fd, p) {
      const d = fds.get(fd);
      if (!d || !d.name) return EBADF;
      dv().setUint8(p, 0); dv().setUint32(p + 4, d.name.length, true); return OK;
    },
    fd_prestat_dir_name(fd, p, n) {
      const d = fds.get(fd);
      if (!d || !d.name) return EBADF;
      u8().set(encoder.encode(d.name).subarray(0, n), p); return OK;
    },

    path_open(dir, _flags, p, n, create, _rb, _ri, fdflags, fdAt) {
      const path = at(dir, p, n);
      if (path === null) return EBADF;
      const isDir = fs.dirs.has(path);
      let entry;
      if (isDir) entry = { kind: 'dir', path };
      else if (create & 2) return ENOTDIR;
      else {
        const there = fs.files.has(path);
        if (there && (create & 1) && (create & 4)) return EEXIST;
        if (!there && !(create & 1)) return ENOENT;
        if (!there) fs.write(path, new Uint8Array(0));
        const file = fs.files.get(path);
        if (create & 8) { file.buf = new Uint8Array(0); file.size = 0; file.shared = false; }
        entry = { kind: 'file', file, pos: 0, append: !!(fdflags & 1) };
      }
      fds.set(next, entry); dv().setUint32(fdAt, next++, true); return OK;
    },
    path_filestat_get(dir, _flags, p, n, statAt) {
      const path = at(dir, p, n);
      if (path === null) return EBADF;
      if (fs.dirs.has(path)) return stat(statAt, DIR, 0);
      const f = fs.files.get(path);
      return f ? stat(statAt, FILE, f.size) : ENOENT;
    },
    path_unlink_file(dir, p, n) { return fs.files.delete(at(dir, p, n)) ? OK : ENOENT; },
    path_create_directory(dir, p, n) {
      const path = at(dir, p, n);
      if (path === null) return EBADF;
      if (fs.dirs.has(path)) return EEXIST;
      fs.dirs.add(path); fs.parents(path); return OK;
    },
    path_remove_directory(dir, p, n) { return fs.dirs.delete(at(dir, p, n)) ? OK : ENOENT; },
    path_rename(d1, p1, n1, d2, p2, n2) {
      const from = at(d1, p1, n1), to = at(d2, p2, n2), f = fs.files.get(from);
      if (!f) return ENOENT;
      fs.files.set(to, f); fs.files.delete(from); fs.parents(to); return OK;
    },
  };

  return {
    imports, fs,
    setMemory(m) { memory = m; },
    /** Output that is still waiting for the rest of a character. */
    flush() { for (const fd of [1, 2]) { const rest = out[fd].decode(); if (rest) onOutput(rest, fd === 2 ? 'stderr' : 'stdout'); } },
  };
}
