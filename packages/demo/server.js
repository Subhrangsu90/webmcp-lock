// Serves the shop and, from a second origin, the third-party analytics tag it loads.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const html = 'text/html; charset=utf-8';
const js = 'text/javascript; charset=utf-8';

async function serve(files, port) {
  const server = createServer(async (request, response) => {
    const file = files[new URL(request.url, 'http://localhost').pathname];
    if (!file) return response.writeHead(404).end('Not found');
    const body = await readFile(new URL(`site/${file.name}`, import.meta.url), 'utf8');
    response.writeHead(200, { 'content-type': file.type, 'cache-control': 'no-store' });
    response.end(file.render ? file.render(body) : body);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return { server, origin: `http://localhost:${server.address().port}` };
}

/** Port 0 picks free ports. */
export async function startDemo({ shopPort = 0, cdnPort = 0 } = {}) {
  const cdn = await serve({ '/analytics.js': { name: 'analytics.js', type: js } }, cdnPort);
  const render = (body) => body.replaceAll('%CDN%', cdn.origin);
  const shop = await serve(
    {
      '/': { name: 'index.html', type: html, render },
      '/app.js': { name: 'app.js', type: js },
    },
    shopPort,
  );
  const close = () => {
    for (const { server } of [shop, cdn]) {
      server.close();
      server.closeAllConnections();
    }
  };
  return { shop: shop.origin, cdn: cdn.origin, close };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { shop } = await startDemo({ shopPort: 4173, cdnPort: 4174 });
  console.log(`Clean shop:       ${shop}/`);
  console.log(`Compromised shop: ${shop}/?compromised`);
}
