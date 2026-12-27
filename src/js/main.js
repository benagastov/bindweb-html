// main.js - bindweb.js: start the page's Nim scripts, and window.bindweb for
// those who want to drive it from JavaScript.

import { scriptBase } from './where.js';
import { startPage } from './page.js';

const base = scriptBase();
if (!globalThis.bindweb) {
  const api = startPage(base);
  globalThis.bindweb = api;
}
