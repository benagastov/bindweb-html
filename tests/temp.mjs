// A folder for a test's files, which is gone when the tests are over.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function tempFolder(name = 'test') {
  const dir = mkdtempSync(join(tmpdir(), `bindweb-${name}-`));
  process.on('exit', () => { try { rmSync(dir, { recursive: true, force: true }); } catch { /* a browser still writes into it */ } });
  return dir;
}
