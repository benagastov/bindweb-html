// Opens pages in a real browser for the tests.
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tempFolder } from './temp.mjs';

const require = createRequire(import.meta.url);
let pw = null;
for (const name of ['playwright', 'playwright-core']) { try { pw = require(name); break; } catch { /* next */ } }
if (!pw) throw new Error('The tests need Playwright: npm install, then npx playwright install chromium');

process.umask(0o022);                    // Chromium's crash handler dies on a private HOME otherwise

/** Which engine the tests run in: chromium, webkit (Safari's) or firefox. */
export const ENGINE = process.env.ENGINE ?? 'chromium';
/** Permissions that only Chromium lets a test give. */
export const permissions = (list) => (ENGINE === 'chromium' ? { permissions: list } : {});

export async function launch({ engine = process.env.ENGINE ?? 'chromium', ...options } = {}) {
  process.env.HOME = process.env.TEST_HOME ?? tempFolder('home');
  if (engine !== 'chromium') return pw[engine].launch(options);
  // An installed Chromium, or the one that Playwright brings along.
  const own = process.env.CHROME ?? '/usr/bin/chromium';
  return pw.chromium.launch({ ...(existsSync(own) ? { executablePath: own } : {}), args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
    '--disable-features=LocalNetworkAccessChecks'], ...options });          // frames without an origin may ask the local test server
}

/** Collect what a page says, for messages when a test fails. */
export function listen(page) {
  const log = [];
  page.on('console', (m) => log.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => log.push(`pageerror: ${e.message}`));
  return log;
}
