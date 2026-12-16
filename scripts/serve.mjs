// Server locale minimo: serve web/ su http://localhost:8124/aura/ (come sarebbe su GitHub Pages)
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../web/', import.meta.url));
const PORT = Number(process.env.PORT || 8124);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };
createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/' || url.pathname === '/aura') { res.writeHead(302, { location: '/aura/' }).end(); return; }
  if (!url.pathname.startsWith('/aura/')) { res.writeHead(404).end(); return; }
  const file = normalize(join(ROOT, decodeURIComponent(url.pathname.slice(6)) || 'index.html'));
  if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  try {
    const s = await stat(file); const t = s.isDirectory() ? join(file, 'index.html') : file;
    res.writeHead(200, { 'content-type': TYPES[extname(t)] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(await readFile(t));
  } catch { res.writeHead(404).end(); }
}).listen(PORT, () => console.log(`Aura su http://localhost:${PORT}/aura/`));
