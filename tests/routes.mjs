// Small server answers the network tests ask for.
const send = (res, status, body, type = 'application/json') => { res.writeHead(status, { 'content-type': type }); res.end(body); };
export const routes = {
  '/api/cities': (req, res) => {
    if (req.method === 'GET') return send(res, 200, JSON.stringify([{ name: 'Kyoto', people: 1440000 }, { name: 'Nara', people: 350000 }]));
    let body = ''; req.on('data', (d) => { body += d; }).on('end', () => send(res, 201, JSON.stringify({ got: body, verb: req.method, type: req.headers['content-type'], extra: req.headers['x-extra'] ?? null })));
  },
  '/api/slow': (req, res) => setTimeout(() => send(res, 200, 'slow answer', 'text/plain'), 150),
  '/api/big': (req, res) => send(res, 200, 'x'.repeat(300000) + 'end', 'text/plain'),
  '/api/bytes': (req, res) => send(res, 200, Buffer.from([0, 1, 2, 255, 0, 7]), 'application/octet-stream'),
  '/api/gone': (req, res) => send(res, 404, '{"error":"no such thing"}'),
};
