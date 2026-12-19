// Zero-dependency static server with SPA fallback and the same security
// headers as production (_headers). Usage: node scripts/dev-server.mjs [dir]
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const port = Number(process.env.PORT || 8080);
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon',
};

async function globalHeaders() {
  try {
    const lines = (await fs.readFile(path.join(root, '_headers'), 'utf8')).split(/\r?\n/);
    const headers = {};
    let inGlobal = false;
    for (const line of lines) {
      if (!line.trim()) continue;
      if (!line.startsWith(' ') && !line.startsWith('\t')) inGlobal = line.trim() === '/*';
      else if (inGlobal) {
        const index = line.indexOf(':');
        headers[line.slice(0, index).trim()] = line.slice(index + 1).trim();
      }
    }
    return headers;
  } catch {
    return {};
  }
}
const securityHeaders = await globalHeaders();

async function readIfFile(file) {
  try {
    const stat = await fs.stat(file);
    return stat.isFile() ? await fs.readFile(file) : null;
  } catch {
    return null;
  }
}

http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === '/admin') pathname = '/admin.html';
  const file = path.normalize(path.join(root, pathname));
  if (!file.startsWith(root)) {
    response.writeHead(403).end('Forbidden');
    return;
  }
  let body = await readIfFile(file);
  let type = types[path.extname(file)] || 'application/octet-stream';
  if (!body) {
    if (path.extname(pathname)) {
      response.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
      return;
    }
    body = await readIfFile(path.join(root, 'index.html'));
    type = types['.html'];
  }
  response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', ...securityHeaders });
  response.end(body);
}).listen(port, () => console.log(`ZU Projects dev server: http://localhost:${port}  (serving ${root})`));
