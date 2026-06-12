// server.js — plain Node http server. No Express, no build step.
// Run: node src/server.js
// Then open http://localhost:3000

const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const {
  search, getEntity, getRelatedEntities, listByType, stats, getGraphSnapshot
} = require('./db');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function sendJSON(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*'
  });
  res.end(body);
}

function serveStatic(req, res, pathname) {
  let filePath = path.join(PUBLIC_DIR, pathname === '/' ? '/index.html' : pathname);
  // prevent path traversal
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const parsed = url.parse(req.url, true);
  const pathname = parsed.pathname;
  const q = parsed.query;

  // ---- API routes ----
  if (pathname === '/api/search') {
    const query = (q.q || '').trim();
    const type = q.type || null;
    if (!query) return sendJSON(res, 200, { results: [] });
    const results = search(query, type, 50);
    return sendJSON(res, 200, { results, count: results.length });
  }

  if (pathname.startsWith('/api/entity/')) {
    const id = decodeURIComponent(pathname.replace('/api/entity/', ''));
    const entity = getEntity(id);
    if (!entity) return sendJSON(res, 404, { error: 'Not found' });
    const related = getRelatedEntities(id);
    return sendJSON(res, 200, { entity, related });
  }

  if (pathname === '/api/list') {
    const type = q.type;
    if (!type) return sendJSON(res, 400, { error: 'type required' });
    return sendJSON(res, 200, { results: listByType(type, 100) });
  }

  if (pathname === '/api/stats') {
    return sendJSON(res, 200, stats());
  }

  if (pathname === '/api/graph') {
    const limit = parseInt(q.limit, 10) || 80;
    return sendJSON(res, 200, getGraphSnapshot(limit));
  }

  // ---- static files ----
  if (req.method === 'GET') {
    return serveStatic(req, res, pathname);
  }

  res.writeHead(405); res.end('Method not allowed');
});

server.listen(PORT, () => {
  console.log(`Discovery Engine running at http://localhost:${PORT}`);
});
