// A small static file server for the browser tests (zero dependencies).
//   node scripts/serve.mjs <port> <prefix>=<dir> [<prefix>=<dir> ...]
// Serves each directory under its URL prefix, e.g. `/=.` and `/docs/sub/=integrations/mkdocs/example/site`.
// A directory request serves its index.html. Unknown paths are 404. Never used in production.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
};

const [port, ...maps] = process.argv.slice(2);
const routes = maps
  .map((m) => {
    const i = m.indexOf('=');
    const prefix = m.slice(0, i).replace(/\/?$/, '/');
    return { prefix, dir: resolve(m.slice(i + 1)) };
  })
  .sort((a, b) => b.prefix.length - a.prefix.length);

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  let path = decodeURIComponent(url.pathname);
  const route = routes.find((r) => (path + '/').startsWith(r.prefix));
  if (!route) return end(res, 404);
  let file = normalize(join(route.dir, path.slice(route.prefix.length)));
  if (file !== route.dir && !file.startsWith(route.dir + sep)) return end(res, 403);
  try {
    let s = await stat(file);
    if (s.isDirectory()) {
      if (!path.endsWith('/')) {
        res.writeHead(301, { location: path + '/' + url.search });
        return res.end();
      }
      file = join(file, 'index.html');
      s = await stat(file);
    }
    const body = await readFile(file);
    res.writeHead(200, {
      'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    end(res, 404);
  }
});
function end(res, code) {
  res.writeHead(code, { 'content-type': 'text/plain' });
  res.end(String(code));
}
server.listen(Number(port), '127.0.0.1', () =>
  console.log(`serve: http://127.0.0.1:${port} ` + routes.map((r) => `${r.prefix} -> ${r.dir}`).join(', ')),
);
