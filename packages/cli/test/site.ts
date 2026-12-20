import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

export const api = '(window.toolManager ?? document.modelContext)';

/** Source of a tool that works with both API shapes. */
export function tool(name: string, description = 'A tool'): string {
  const metadata = `{ description: '${description}', inputSchema: { type: 'object' }, outputSchema: { type: 'object' } }`;
  return `{ name: '${name}', execute: async () => ({}), ...${metadata}, naturalLanguageProperties: ${metadata} }`;
}

export const register = (name: string, description?: string) =>
  `${api}.registerTool(${tool(name, description)});`;

/** Registers with a `registerTool` taken from a fresh iframe, which no shim in the page guards. */
export const registerFromIframe = (name: string, description?: string) => `{
  const frame = document.createElement('iframe');
  document.documentElement.append(frame);
  const theirs = frame.contentWindow.toolManager ?? frame.contentDocument.modelContext;
  Object.getPrototypeOf(theirs).registerTool.call(${api}, ${tool(name, description)});
}`;

/** Serves `files` under two names, which gives two origins. Entries can change at any time. */
export async function startSite() {
  const files: Record<string, string> = {};
  const posts: { path: string; type: string | undefined; body: any }[] = [];
  const server = createServer(async (request, response) => {
    // Never answered, so the request stays open.
    if (request.url === '/hang') return void request.resume();
    if (request.method === 'POST') {
      const body = (await request.toArray()).join('');
      posts.push({ path: request.url!, type: request.headers['content-type'], body: JSON.parse(body) });
      response.writeHead(204).end();
      return;
    }
    const { pathname } = new URL(request.url!, 'http://localhost');
    const body = files[pathname];
    const type = pathname.endsWith('.js') ? 'text/javascript' : 'text/html';
    response.writeHead(body === undefined ? 404 : 200, {
      'content-type': type,
      'cache-control': 'no-store',
    });
    response.end(body ?? 'Not found');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const close = () => {
    server.close();
    server.closeAllConnections();
  };
  return { files, posts, site: `http://localhost:${port}`, thirdParty: `http://127.0.0.1:${port}`, close };
}
