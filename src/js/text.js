// text.js - putting text safely into HTML.
export const escapeText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const escapeAttribute = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
/** JavaScript code the way it can stand inside <script>. */
export const inScript = (code) => code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
