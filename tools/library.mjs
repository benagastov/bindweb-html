// Which parts of Nim's standard library go into the browser's compiler.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { slim } from './slim.mjs';
import { walk } from './toolchain-node.mjs';

// Things a web page has no use for: sockets, processes, other systems' files,
// wrappers around C libraries. src/js/explain.js tells people what to use instead.
const LEAVE_OUT = [
  /^(arch|deprecated|genode|genode_cpp|js|windows|wrappers|impure|packages|nimrtl|stdlib_examples)(\/|\.|$)/,
  /^pure\/(async(dispatch|net|httpserver|file|ftpclient|macro|futures|streams)|httpclient|net|nativesockets|selectors|osproc|smtp|ssl_certs|ssl_config|memfiles|dynlib|coro|browsers|cgi|nimprof|nimtracker|reservedmem|distros|rlocks|segfaults|registry|dynlib|volatile|matchers|unidecode|htmlparser_test)\b/,
  /^pure\/(ioselects|unidecode|concurrency)\//,
  /^std\/(async|net|socketstreams|sysrand|tempfiles|typedthreads|locks|sharedlist|sharedtables|threadlocal|wasmio)/,
  /^std\/private\/(win_|threadtypes|syslocks|osselect)/,
];
// Left out by a pattern above, but other modules need them.
const KEEP = [/^std\/sysrand\.nim$/, /^std\/private\/(threadtypes|syslocks)\.nim$/, /^pure\/unidecode\//, /^pure\/unidecode\.nim$/, /^std\/locks\.nim$/];

/** @returns {Map<string, Uint8Array>} path below lib/ -> contents */
export function standardLibrary(nimLib, { slimmed = true } = {}) {
  const files = new Map();
  for (const path of walk(nimLib)) {
    if (!/\.nim(ble)?$/.test(path)) continue;
    if (LEAVE_OUT.some((r) => r.test(path)) && !KEEP.some((r) => r.test(path))) continue;
    const text = readFileSync(join(nimLib, path), 'utf8');
    files.set(path, Buffer.from(slimmed && path.endsWith('.nim') ? slim(text) : text));
  }
  return files;
}
