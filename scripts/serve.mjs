// Tiny static file server for local testing: `task run` or `npm start` → http://localhost:8080.
// If 8080 is busy it takes the next free port. With PORT set it uses exactly that port.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const requestedPort = Number(process.env.PORT);
const firstPort = requestedPort || 8080;
const lastPort = requestedPort ? firstPort : firstPort + 20;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

async function handle(req, res) {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(root, path));
  if (!file.startsWith(root)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}

function listen(port) {
  const server = createServer(handle);
  server.once('error', (err) => {
    if (err.code !== 'EADDRINUSE') throw err;
    if (port < lastPort) {
      console.log(`Port ${port} is in use, trying ${port + 1}`);
      listen(port + 1);
      return;
    }
    console.error(requestedPort
      ? `Port ${port} is in use. Stop what is using it, or set PORT to another port.`
      : `Ports ${firstPort}-${lastPort} are all in use. Set PORT to a free port.`);
    process.exitCode = 1;
  });
  server.listen(port, () => console.log(`Gym Rotation running at http://localhost:${port}`));
}

listen(firstPort);
