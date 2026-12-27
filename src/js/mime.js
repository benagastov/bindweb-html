// mime.js - the kind of a file, by the end of its name.
const TYPES = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', map: 'application/json',
  webmanifest: 'application/manifest+json', wasm: 'application/wasm', pack: 'application/octet-stream', nim: 'text/plain; charset=utf-8', toml: 'text/plain; charset=utf-8',
  txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', csv: 'text/csv; charset=utf-8', xml: 'application/xml', pdf: 'application/pdf', zip: 'application/zip',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon',
  woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm',
};
export const mimeOf = (name) => TYPES[/\.(\w+)$/.exec(name.split(/[?#]/)[0])?.[1].toLowerCase()] ?? 'application/octet-stream';
