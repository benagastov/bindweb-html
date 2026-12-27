// app.js - bindweb-app.js: runs a page made by the builder. The program is
// compiled already, so this file is small and nothing else is downloaded.

import { gunzip } from './compiler/archive.js';
import { announce, Runner } from './runner.js';

async function bytes(info) {
  if (info.data) return gunzip(Uint8Array.from(atob(info.data), (c) => c.charCodeAt(0)));    // one file: compressed inside the page
  const r = await fetch(new URL(info.url, document.baseURI));
  if (!r.ok) throw new Error(`${info.url} could not be loaded: the server answered ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

async function start() {
  const programs = [];
  for (const el of document.querySelectorAll('script[type="bindweb-program"]')) {
    const info = JSON.parse(el.textContent);
    const places = [...document.querySelectorAll(`script[type="bindweb-script"][data-program="${info.id}"]`)];
    const [wasm, ...files] = await Promise.all([bytes(info.wasm), ...Object.values(info.files ?? {}).map(bytes)]);
    const runner = new Runner({
      scripts: places.map((p) => ({ el: p, target: p.getAttribute('target'), terminal: p.hasAttribute('terminal') })),
      config: info.config, apps: info.main ? [...document.querySelectorAll('[nim-app]')].filter((a) => !a.parentElement.closest('[nim-app]')) : [],
      handlers: info.handlers, data: new Map(Object.keys(info.files ?? {}).map((path, i) => [path, files[i]])),
    });
    programs.push(runner.start(wasm).catch((e) => { runner.failed({ message: e.message, cause: e }); return false; }));
  }
  const all = await Promise.all(programs);
  document.documentElement.dataset.bindweb = all.every(Boolean) ? 'ready' : 'error';
  announce('ready', { ok: all.every(Boolean) });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
