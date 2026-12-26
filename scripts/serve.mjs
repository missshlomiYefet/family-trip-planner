// Serves the app on http://localhost:3000 for trying it locally. Only the app's own files.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const types = { html: 'text/html', js: 'text/javascript', css: 'text/css' };
const root = new URL('../', import.meta.url);

createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
  if (!/^((index|about|privacy|terms)\.html|(js|css)\/[\w-]+\.(js|css))$/.test(path)) return res.writeHead(404).end('Not found');
  try {
    const body = await readFile(new URL(path, root));
    res.writeHead(200, { 'content-type': `${types[path.split('.').pop()]}; charset=utf-8` }).end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(3000, '127.0.0.1', () => console.log('Open http://localhost:3000'));
