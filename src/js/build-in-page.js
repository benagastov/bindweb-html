// build-in-page.js - bindweb-build.js: the page builder for the browser. Loaded
// when a page calls `bindweb.build(html)`, for example the playground.

import app from 'virtual:app';
import appTerminal from 'virtual:app-terminal';
import { BuildError, buildPage } from './builder.js';

/** @returns {Promise<{html: string, remote: string[], uses: string[]}>} one page with everything inside */
globalThis.bindwebBuild = async (page, html, { url = document.baseURI, mode = 'release', label = 'the page' } = {}) => {
  try {
    const made = await buildPage({
      html, url, label, mode, single: true, get: (address, options) => page.get(address, options),
      compile: (input) => page.compile(input), runtime: async (terminal) => (terminal ? appTerminal : app),
    });
    return { html: made.html, remote: made.remote, uses: made.uses };
  } catch (e) {
    if (e instanceof BuildError) throw Object.assign(new Error([e.report.title, e.report.place].filter(Boolean).join(' - ')), { report: e.report });
    throw e;
  }
};
