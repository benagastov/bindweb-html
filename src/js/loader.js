// loader.js - the addresses under which bindweb.js can be found: a file in a
// folder, or a short address at a CDN. The page loader, the editor and the page
// builder share this knowledge.

const FILE = /(^|\/)bindweb(\.standalone)?\.js([?#]|$)/;
const NPM = /^((?:https?:)?\/\/(?:cdn\.jsdelivr\.net\/npm|unpkg\.com)\/)bindweb(?:@[^/?#]*)?(?:\/[^?#]*)?(?:[?#]|$)/;
const GITHUB = /^((?:https?:)?\/\/cdn\.jsdelivr\.net\/gh\/[^/?#]+\/[^/@?#]+)(?:@v?\d+(?:\.\d+){0,2})?(\/(?:[^?#]*\/)?)[^/?#]*(?:[?#]|$)/;

/** Whether a script tag with this address loads BindWeb: .../bindweb.js, or //cdn.jsdelivr.net/npm/bindweb@0.1 */
export const isLoader = (src) => FILE.test(src) || (NPM.test(src) && !/\/bindweb-[\w-]+\.js/.test(src));

/**
 * The folder with the compiler, for a loader with this address.
 *
 * At a CDN, an address without a full version ("bindweb@0.1") can mean another
 * version tomorrow. Loader and compiler have to fit together, so the compiler
 * always comes from the folder of the loader's own version.
 */
export function folderOf(src, version) {
  const npm = NPM.exec(src);
  if (npm) return `${npm[1]}bindweb@${version}/dist/`;
  const gh = GITHUB.exec(src);
  if (gh) return `${gh[1]}@${version}${gh[2]}`;
  return new URL('./', src).href;
}
