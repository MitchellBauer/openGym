// Stand-in for the nginx "web" container, for running openGym on Windows without Docker.
// Serves frontend/dist, serves catalogue/media at /exercise-media/, and proxies /api to the
// Node API. No dependencies; it mirrors the parts of web/nginx.conf.template that matter
// for a single-box install (no BASE_PATH, no /mcp, no Cloudflare header handling).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(root, 'frontend', 'dist');
const MEDIA = path.join(root, 'catalogue', 'media');
const WEB_PORT = Number(process.env.WEB_PORT || 8080);
const API_PORT = Number(process.env.PORT || 3000);
const API_HOST = process.env.API_HOST || '127.0.0.1';
const MEDIA_MAX = 112 * 1024 * 1024; // matches MEDIA_UPLOAD_MAX in compose
const API_MAX = 5 * 1024 * 1024;

// Same policy as web/Dockerfile. Override with CONTENT_SECURITY_POLICY in .env if you need to.
const CSP = process.env.CONTENT_SECURITY_POLICY ||
  "default-src 'self'; script-src 'self' 'sha256-G6hveK3W3qL6wotsg9mMbpCvPnzXurSHhi8Jb3TS2Vc='; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob: https:; font-src 'self' data:; connect-src 'self' https: http:; worker-src 'self'; manifest-src 'self'; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.txt': 'text/plain; charset=utf-8',
};

const secHeaders = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': CSP,
};

function cacheFor(rel) {
  if (/^\/assets\/[^/]+-[A-Za-z0-9_-]+\.(js|css)$/.test(rel)) return 'public, max-age=31536000, immutable';
  if (/^\/exercise-media\//.test(rel) || /\.(png|jpe?g|gif|ico|svg|woff2?|webp|avif|mp4)$/i.test(rel)) return 'public, max-age=2592000, immutable';
  return 'no-cache, must-revalidate';
}

function resolveFile(base, rel) {
  let p;
  try { p = decodeURIComponent(rel); } catch { return null; }
  const full = path.resolve(base, '.' + p);
  if (full !== base && !full.startsWith(base + path.sep)) return null; // no path traversal
  try {
    let st = fs.statSync(full);
    if (st.isDirectory()) {
      const idx = path.join(full, 'index.html');
      st = fs.statSync(idx);
      return { file: idx, st };
    }
    return { file: full, st };
  } catch { return null; }
}

function sendFile(req, res, hit, rel, extra = {}) {
  const { file, st } = hit;
  const headers = {
    'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': cacheFor(rel), 'Accept-Ranges': 'bytes', ...secHeaders, ...extra,
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : st.size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : st.size - 1;
    end = Math.min(end, st.size - 1);
    if (start > end || start >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
    return req.method === 'HEAD' ? res.end() : fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { ...headers, 'Content-Length': st.size });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

function proxy(req, res, limit) {
  const len = Number(req.headers['content-length'] || 0);
  if (len > limit) { res.writeHead(413); return res.end('Payload too large'); }
  const headers = { ...req.headers };
  const peer = req.socket.remoteAddress || '';
  headers['x-real-ip'] = peer;
  headers['x-forwarded-for'] = peer; // overwrite, never append: a client cannot forge its address
  headers['x-forwarded-proto'] = 'http';
  delete headers['cf-connecting-ip'];
  const up = http.request({ host: API_HOST, port: API_PORT, method: req.method, path: req.url, headers }, (ur) => {
    res.writeHead(ur.statusCode, ur.headers);
    ur.pipe(res);
  });
  let seen = 0;
  req.on('data', (c) => { seen += c.length; if (seen > limit) { up.destroy(); res.writeHead(413); res.end('Payload too large'); } });
  up.on('error', () => { if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain' }); res.end('API is not reachable'); });
  req.pipe(up);
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const rel = url.pathname;

  if (rel.startsWith('/api/media/')) return proxy(req, res, MEDIA_MAX);
  if (rel.startsWith('/api/') || /^\/\.well-known\/(oauth-authorization-server|oauth-protected-resource|openid-configuration)/.test(rel)) return proxy(req, res, API_MAX);
  if (rel === '/mcp') {
    res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end('{"jsonrpc":"2.0","error":{"code":-32000,"message":"MCP is not running on this openGym server"},"id":null}');
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }

  if (rel.startsWith('/exercise-media/')) {
    const hit = resolveFile(MEDIA, rel.slice('/exercise-media'.length));
    if (hit) return sendFile(req, res, hit, rel, { 'Cross-Origin-Resource-Policy': 'same-origin' });
    res.writeHead(404); return res.end('Not found');
  }

  const hit = resolveFile(DIST, rel);
  if (hit) return sendFile(req, res, hit, rel);
  res.writeHead(302, { Location: '/' + url.search }); // same as nginx's @root fallback
  res.end();
}).listen(WEB_PORT, () => console.log(`openGym web on http://localhost:${WEB_PORT}  (api -> ${API_HOST}:${API_PORT})`));
