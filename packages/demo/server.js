// Serves the shop and, from a second origin, the third-party analytics tag it loads.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const html = 'text/html; charset=utf-8';
const js = 'text/javascript; charset=utf-8';

const REPORT_PATH = '/webmcp-violations';
const MAX_REPORT_LENGTH = 10_000;

/** A minimal report endpoint. Anyone can send reports, so a real one must not trust them. */
async function receive(request, response) {
  try {
    let body = '';
    for await (const chunk of request) {
      body += chunk;
      if (body.length > MAX_REPORT_LENGTH) return response.writeHead(413).end();
    }
    const { reason, tool, script, page } = JSON.parse(body);
    console.log('Report received:', { reason, tool, script, page });
    response.writeHead(204).end();
  } catch {
    response.writeHead(400).end();
  }
}

async function serve(files, port) {
  const server = createServer(async (request, response) => {
    if (request.method === 'POST' && request.url === REPORT_PATH) return receive(request, response);
    const file = files[new URL(request.url, 'http://localhost').pathname];
    if (!file) return response.writeHead(404).end('Not found');
    const body =
      file.body ?? (await readFile(new URL(`site/${file.name}`, import.meta.url), 'utf8'));
    response.writeHead(200, { 'content-type': file.type, 'cache-control': 'no-store' });
    response.end(file.render ? file.render(body) : body);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return { server, origin: `http://localhost:${server.address().port}` };
}

/** Port 0 picks free ports. `shim` is the script that guards the /protected copy of the shop. */
export async function startDemo({ shopPort = 0, cdnPort = 0, shim = '' } = {}) {
  const cdn = await serve({ '/analytics.js': { name: 'analytics.js', type: js } }, cdnPort);
  const render = (guard) => (body) => body.replace('%SHIM%', guard).replace('%CDN%', cdn.origin);
  const shop = await serve(
    {
      '/': { name: 'index.html', type: html, render: render('') },
      '/protected': {
        name: 'index.html',
        type: html,
        render: render('<script src="/webmcp-lock.js"></script>'),
      },
      '/webmcp-lock.js': { body: shim, type: js },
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
  const shim = await readFile(new URL('webmcp-lock.js', import.meta.url), 'utf8').catch(() => {
    console.warn('webmcp-lock.js is missing, so /protected is not guarded. See the README.');
    return '';
  });
  const { shop } = await startDemo({ shopPort: 4173, cdnPort: 4174, shim });
  console.log(`Clean shop:             ${shop}/`);
  console.log(`Compromised shop:       ${shop}/?compromised`);
  console.log(`Compromised, protected: ${shop}/protected?compromised`);
}
