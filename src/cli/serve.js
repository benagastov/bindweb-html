// serve.js - a small web server for a folder: for `bindweb serve` and the tests.
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, normalize } from 'node:path';
import { mimeOf } from '../js/mime.js';

/** Files of a folder, without hidden ones and node_modules. */
export function walk(dir, skip = () => false, base = '') {
  const out = [];
  for (const item of readdirSync(join(dir, base), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const path = base ? `${base}/${item.name}` : item.name;
    if (item.name.startsWith('.') || item.name === 'node_modules' || skip(path)) continue;
    if (item.isDirectory()) out.push(...walk(dir, skip, path)); else if (item.isFile()) out.push(path);
  }
  return out;
}

const RELOAD = '\n<script>new EventSource("/_bindweb/changes").onmessage = () => location.reload();</script>\n';

/**
 * @param {string} root
 * @param {{port?: number, host?: string, routes?: object, extra?: object, live?: boolean, onChange?: Function}} options
 *   extra: more HTTP headers; live: pages reload when a file of the folder changes
 */
export function serve(root, { port = 0, host = '127.0.0.1', routes = {}, extra = {}, live = false, onChange = () => {} } = {}) {
  const seen = [], waiting = new Set();
  const server = createServer((req, res) => {
    const plain = (status, text) => { res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' }); res.end(text); };
    let path;
    try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return plain(400, 'Bad address'); }
    seen.push(path);
    if (Object.hasOwn(routes, path)) return routes[path](req, res);
    if (live && path === '/_bindweb/changes') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      res.write(': hello\n\n');
      waiting.add(res);
      req.on('close', () => waiting.delete(res));
      return undefined;
    }
    let file = normalize(join(root, path));
    if (file !== normalize(root) && !file.startsWith(normalize(`${root}/`))) return plain(403, 'Not allowed');
    if (existsSync(file) && statSync(file).isDirectory()) {
      if (!path.endsWith('/')) { res.writeHead(302, { location: `${path}/` }); return res.end(); }
      file = join(file, 'index.html');
      if (!existsSync(file)) return plain(404, `This folder has no index.html. Pages in it: ${readdirSync(join(root, path)).filter((f) => f.endsWith('.html')).join(', ') || 'none'}`);
    }
    if (!existsSync(file)) return plain(404, `Not found: ${path}`);
    const headers = { 'content-type': mimeOf(file), 'cache-control': 'no-cache', 'access-control-allow-origin': '*', ...extra };
    if (live && /\.html?$/.test(file)) {
      const html = readFileSync(file, 'utf8'), at = html.lastIndexOf('</body>');
      res.writeHead(200, headers);
      return res.end(at < 0 ? html + RELOAD : html.slice(0, at) + RELOAD + html.slice(at));
    }
    res.writeHead(200, { ...headers, 'content-length': statSync(file).size });
    return createReadStream(file).pipe(res);
  });

  let timer = null;
  if (live) {
    const state = () => { try { return walk(root).slice(0, 5000).map((f) => { const s = statSync(join(root, f)); return `${f}:${s.mtimeMs}:${s.size}`; }); } catch { return null; } };
    let last = state();
    timer = setInterval(() => {
      const now = state();
      if (!now || !last || now.join('|') === last.join('|')) { last = now ?? last; return; }
      const before = new Set(last);
      onChange(now.filter((f) => !before.has(f)).map((f) => f.split(':')[0]));
      last = now;
      for (const res of waiting) res.write('data: changed\n\n');
    }, 400);
    timer.unref?.();
  }
  return new Promise((ok, no) => {
    server.on('error', no);
    server.listen(port, host, () => ok({
      url: `http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${server.address().port}`, seen, server,
      close: () => { clearInterval(timer); for (const res of waiting) res.end(); server.close(); server.closeAllConnections?.(); },
    }));
  });
}
