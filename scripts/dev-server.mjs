// Local preview server: serves the static site with clean URLs and runs api/*.js
// handlers the way Vercel does. Reads secrets from .env.local (never committed).
// Usage: node scripts/dev-server.mjs   ->  http://localhost:3000
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { addBusinessFooter } from './add-business-footer.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const require = createRequire(import.meta.url);
const PORT = 3000;

const envFile = path.join(root, '.env.local');
function loadEnv() { // re-read on every API call, so edits apply without a restart
  if (!fs.existsSync(envFile)) return;
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && m[2] !== '') process.env[m[1]] = m[2];
  }
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.pdf': 'application/pdf',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.xml': 'application/xml'
};

function resolveStatic(urlPath) {
  const clean = path.normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, '');
  const base = path.join(root, clean);
  if (!base.startsWith(root)) return null;
  for (const c of [base, base + '.html', path.join(base, 'index.html')]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return null;
}

async function runApi(req, res, urlPath) {
  const file = resolveStatic(urlPath.replace(/\/$/, '') + '.js');
  if (!file || urlPath.split('/').some((seg) => seg.startsWith('_'))) { res.writeHead(404); return res.end('not found'); }
  loadEnv();
  let raw = '';
  for await (const chunk of req) raw += chunk;
  try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = raw; }
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (obj) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(obj)); return res; };
  delete require.cache[file];
  try { await require(file)(req, res); } catch (error) {
    console.error('[api]', urlPath, error);
    if (!res.headersSent) res.status(500).json({ ok: false, error: 'server_error' });
  }
}

http.createServer((req, res) => {
  const urlPath = new URL(req.url, 'http://localhost').pathname;
  if (urlPath.startsWith('/api/')) return runApi(req, res, urlPath);
  const file = resolveStatic(urlPath);
  if (!file) { res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }); return fs.createReadStream(path.join(root, '404.html')).pipe(res); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  // Same footer step as the Vercel build, so local pages match production.
  if (file.endsWith('.html')) return res.end(addBusinessFooter(fs.readFileSync(file, 'utf8')));
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log('Metanomia dev server: http://localhost:' + PORT));
