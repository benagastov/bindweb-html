// Builds toolchain/sysroot: the C headers and the C library of a page's program.
// Source: wasi-libc (from the wasi-sdk release below), without what a page never
// needs, plus toolchain-src/libc. Needs clang and llvm-ar from an Emscripten SDK.
// The result is committed; nobody needs this to use BindWeb.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { standardLibrary } from './library.mjs';
import { convert, readArchive, writeArchive } from './object.mjs';
import { ROOT } from './toolchain-node.mjs';

const RELEASE = 'https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-20/';
const DOWNLOADS = {
  'wasi-sysroot-20.0.tar.gz': '80e95a591ee91b693375576308a3eba0054af7318afdb19e1f00b6efacad58fa',
  'libclang_rt.builtins-wasm32-wasi-20.0.tar.gz': '38448a5629ba9b95269d456f18ea4880a4bf080841f9251561b8de550e2b703c',
};
const cache = join(homedir(), '.cache/bindweb-libc');
const clang = join(process.env.EMSDK ?? '/opt/emsdk', 'upstream/bin/clang');
const nimLib = process.env.NIM_LIB ?? '/opt/nim-2.0.14/lib';
const target = join(ROOT, 'toolchain/sysroot'), own = join(ROOT, 'toolchain-src/libc');

mkdirSync(cache, { recursive: true });
for (const [name, sum] of Object.entries(DOWNLOADS)) {
  const file = join(cache, name);
  if (!existsSync(file)) execFileSync('curl', ['-fsSL', '-o', file, RELEASE + name]);
  const got = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (got !== sum) throw new Error(`${name} has the wrong checksum: ${got}`);
  execFileSync('tar', ['xzf', file, '-C', cache]);
}
const sys = join(cache, 'wasi-sysroot'), include = join(sys, 'include');

// ---- which C functions can a Nim program ask for? ---------------------------------
const wanted = new Set(('main _start __main_void malloc free calloc realloc memcpy memmove memset memcmp memchr strlen strcmp strncmp exit abort atexit '
  + 'printf fprintf snprintf sprintf fputs fputc puts putchar fwrite fflush stdout stderr stdin strtod strtol strtoll strtoul strtoull qsort raise errno _CLOCK_REALTIME _CLOCK_MONOTONIC').split(' '));
const headers = new Set('stdio.h stdlib.h string.h math.h time.h errno.h ctype.h unistd.h sys/stat.h sys/types.h sys/time.h fcntl.h dirent.h limits.h stdint.h inttypes.h locale.h fenv.h float.h stdarg.h stdbool.h stddef.h'.split(' '));
const nim = [...standardLibrary(nimLib, { slimmed: false })].filter(([p]) => p.endsWith('.nim'));
for (const [, data] of nim) {
  const text = data.toString();
  // Any word of a module that uses C could be the name of a C function.
  if (/importc/.test(text)) for (const m of text.matchAll(/\w+/g)) wanted.add(m[0]);
  for (const m of text.matchAll(/"<([\w/]+\.h)>"/g)) headers.add(m[1]);
}

// ---- the library ---------------------------------------------------------------------
const compile = (file) => {
  const out = join(cache, 'extras.o');
  execFileSync(clang, ['--target=wasm32-wasi', `--sysroot=${sys}`, '-O2', '-mbulk-memory', '-mno-sign-ext', '-fno-builtin', '-c', file, '-o', out]);
  return new Uint8Array(readFileSync(out));
};
const extras = { name: 'bindweb.o', ...convert(compile(join(own, 'extras.c'))) };
const replaced = new Set(extras.defines);
const objects = [extras];
// The allocator asks for the end of the first memory; wcc's linker does not
// know it. Address 0 makes it work that out by itself.
const absent = new Set(['__heap_end']);
for (const file of [join(sys, 'lib/wasm32-wasi/libc.a'), join(cache, 'lib/wasi/libclang_rt.builtins-wasm32.a')]) {
  for (const [name, data] of readArchive(new Uint8Array(readFileSync(file)))) {
    const o = { name, ...convert(new Uint8Array(data), absent) };
    if (o.defines.length && !o.defines.every((n) => replaced.has(n))) objects.push(o);
  }
}
const offers = new Map();
for (const o of objects) for (const n of o.defines) if (!offers.has(n)) offers.set(n, o);
const crt = convert(new Uint8Array(readFileSync(join(sys, 'lib/wasm32-wasi/crt1.o'))));
const used = new Set([extras]);
const queue = [...wanted, ...crt.needs, ...extras.needs];
while (queue.length) {
  const o = offers.get(queue.pop());
  if (o && !used.has(o)) { used.add(o); queue.push(...o.needs); }
}

rmSync(target, { recursive: true, force: true });
mkdirSync(join(target, 'usr/lib'), { recursive: true });
const archive = writeArchive(objects.filter((o) => used.has(o)));
writeFileSync(join(target, 'usr/lib/libc.a'), archive, { mode: 0o644 });
writeFileSync(join(target, 'usr/lib/crt1.o'), crt.data, { mode: 0o644 });

// ---- the headers: those that are named, and those that they include ---------------------
const mine = { 'signal.h': 'signal.h', 'pthread.h': 'pthread.h', 'sys/syscall.h': 'syscall.h' };
const compilers = join(ROOT, 'toolchain/wcc/include');      // stddef.h and others belong to the compiler
const done = new Set();
const bare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^[ \t]*\/\/.*$/gm, '').replace(/[ \t]+$/gm, '').replace(/\n{2,}/g, '\n');
const take = (name, from) => {
  if (done.has(name)) return;
  const places = [mine[name] && join(own, mine[name]), join(compilers, name), join(include, name)];
  const file = places.find((p) => p && existsSync(p));
  if (!file) return;
  done.add(name);
  const text = bare(readFileSync(file, 'utf8'));
  mkdirSync(dirname(join(target, 'usr/include', name)), { recursive: true });
  writeFileSync(join(target, 'usr/include', name), text, { mode: 0o644 });
  for (const m of text.matchAll(/#\s*include\s+[<"]([^>"]+)[>"]/g)) { take(m[1], name); if (name.includes('/')) take(join(dirname(name), m[1]), name); }
};
for (const h of [...headers, 'signal.h', 'pthread.h', 'alloca.h', 'stdnoreturn.h']) take(h);
console.log(`libc.a: ${used.size} of ${objects.length} objects, ${archive.length >> 10} KB; ${done.size} headers`);
