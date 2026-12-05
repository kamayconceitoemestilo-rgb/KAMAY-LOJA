// Servidor de produção: arquivos estáticos de dist/ + POST /api/checkout. O token da Nuvemshop vive só aqui (variáveis de ambiente).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const dist = join(root, 'dist');
const { handleCheckout } = await import(pathToFileURL(join(root, 'dist-server/checkout.mjs')).href);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff': 'font/woff', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain', '.json': 'application/json' };
const security = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-frame-options': 'SAMEORIGIN' };

async function body(req, limit = 20000) {
  let data = '';
  for await (const chunk of req) { data += chunk; if (data.length > limit) break; }
  return data;
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/api/checkout') {
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }).end(); return; }
      // Atrás de proxy (ex.: Vercel/Nginx) o IP real vem em x-forwarded-for.
      const ip = (req.headers['x-forwarded-for']?.toString().split(',')[0] || req.socket.remoteAddress || '').trim();
      const r = await handleCheckout({ body: await body(req), cookie: req.headers.cookie, ip });
      res.writeHead(r.status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...security }).end(r.body);
      return;
    }
    let file = normalize(join(dist, decodeURIComponent(url.pathname)));
    if (!file.startsWith(dist)) { res.writeHead(403).end(); return; }
    let s = await stat(file).catch(() => null);
    if (s?.isDirectory()) { file = join(file, 'index.html'); s = await stat(file).catch(() => null); }
    const found = !!s;
    if (!found) file = join(dist, '404.html');
    const cache = file.includes('/assets/') || file.includes('/fonts/') || file.includes('/images/') ? 'public, max-age=3600' : 'no-cache';
    res.writeHead(found ? 200 : 404, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': cache, ...security }).end(await readFile(file));
  } catch (e) {
    console.error(e);
    res.writeHead(500).end('Erro interno');
  }
}).listen(Number(process.env.PORT) || 4173, () => console.log(`KAMAY em http://localhost:${process.env.PORT || 4173}`));
