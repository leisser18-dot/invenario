import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', 'frontend');
const PORT = process.env.PORT || 8787;
const WORKER_ORIGIN = process.env.WORKER_ORIGIN || 'https://invenario.leisser-18.workers.dev';

const MIME = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.json':'application/json; charset=utf-8', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg',
  '.svg':'image/svg+xml', '.ico':'image/x-icon', '.webp':'image/webp', '.woff2':'font/woff2', '.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};

function serveFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  // Proxy API calls to the deployed worker
  if (url.pathname.startsWith('/api/')) {
    try {
      const target = WORKER_ORIGIN + url.pathname + url.search;
      const headers = { 'content-type': req.headers['content-type'] || 'application/json', 'origin': 'http://localhost:' + PORT, 'referer': 'http://localhost:' + PORT + '/' };
      let body;
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        body = Buffer.concat(chunks);
      }
      const r = await fetch(target, { method: req.method, headers, body });
      const text = await r.text();
      res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/json', 'access-control-allow-origin': '*' });
      res.end(text);
    } catch (e) {
      res.writeHead(502, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok:false, error: 'Proxy error: ' + e.message }));
    }
    return;
  }
  // Static files
  let reqPath = decodeURIComponent(url.pathname);
  if (reqPath === '/') reqPath = '/index.html';
  const filePath = path.join(ROOT, reqPath);
  if (!filePath.startsWith(ROOT)) { res.writeHead(403); res.end('Forbidden'); return; }
  fs.stat(filePath, (err, st) => {
    if (!err && st.isDirectory()) return serveFile(res, path.join(filePath, 'index.html'));
    if (!err && st.isFile()) return serveFile(res, filePath);
    // SPA fallback
    serveFile(res, path.join(ROOT, 'index.html'));
  });
});

server.listen(PORT, () => {
  console.log(`Dev server running at http://localhost:${PORT}`);
  console.log(`Serving static files from ${ROOT}`);
  console.log(`Proxying /api/* to ${WORKER_ORIGIN}`);
});
