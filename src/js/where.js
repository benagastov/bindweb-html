// where.js - finds the folder this script was loaded from, so the page needs no
// settings: the toolchain sits next to bindweb.js, wherever that is.

import { folderOf, isLoader } from './loader.js';

export function scriptBase() {
  const here = document.currentScript?.src
    || [...document.scripts].find((s) => isLoader(s.src))?.src
    || /(?:\(|@|\s)((?:https?|file):\/\/[^\s)]+?):\d+:\d+/.exec(new Error().stack ?? '')?.[1]
    || document.baseURI;
  return folderOf(here, __VERSION__);
}
