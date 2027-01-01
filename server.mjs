import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5170);

const HUB_DIR = path.join(__dirname, 'hub');
const GAME_DIRS = {
  pool: path.join(__dirname, 'pool', 'dist'),
  'vs-racing': path.join(__dirname, 'vs-racing', 'dist'),
  'word-search': path.join(__dirname, 'word-search', 'dist'),
  maze: path.join(__dirname, 'maze', 'dist'),
  'air-hockey': path.join(__dirname, 'air-hockey', 'dist'),
  'mini-golf': path.join(__dirname, 'mini-golf', 'dist'),
  sudoku: path.join(__dirname, 'sudoku', 'dist'),
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

function serveFile(res, rootDir, relPath) {
  const safeRel = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
  let target = path.join(rootDir, safeRel);

  // Strict containment check
  if (!target.startsWith(rootDir)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
    target = path.join(target, 'index.html');
  }

  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
    // Fallback to SPA index.html when navigating within a game root
    const fallback = path.join(rootDir, 'index.html');
    if (fs.existsSync(fallback)) {
      target = fallback;
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found — run "npm run build:all" first.');
      return;
    }
  }

  const ext = path.extname(target).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': mime,
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
  });
  fs.createReadStream(target).pipe(res);
}

const server = http.createServer((req, res) => {
  const urlObj = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = decodeURIComponent(urlObj.pathname);

  // Route /games/<id> -> redirect to /games/<id>/ so relative ./assets resolve cleanly
  const gameMatch = pathname.match(/^\/games\/(pool|vs-racing|word-search|maze|air-hockey|mini-golf|sudoku)(\/.*)?$/);
  if (gameMatch) {
    const [, gameId, rest] = gameMatch;
    if (!rest) {
      res.writeHead(302, { Location: `/games/${gameId}/` });
      res.end();
      return;
    }
    const rel = rest === '/' ? 'index.html' : rest.slice(1);
    serveFile(res, GAME_DIRS[gameId], rel);
    return;
  }

  // Hub root assets
  const hubRel = pathname === '/' ? 'index.html' : pathname.slice(1);
  serveFile(res, HUB_DIR, hubRel);
});

server.listen(PORT, () => {
  console.log(`\n  JUEGOS ARCADE HUB ready!`);
  console.log(`  ➜  Local:   http://localhost:${PORT}/\n`);
  console.log(`  Games loaded:`);
  for (const [id, dir] of Object.entries(GAME_DIRS)) {
    const built = fs.existsSync(path.join(dir, 'index.html'));
    console.log(`    • ${id.padEnd(12)} ${built ? '✓ ready' : '✗ missing dist/'}  (/games/${id}/)`);
  }
  console.log('');
});
