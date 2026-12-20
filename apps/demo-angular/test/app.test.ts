import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

let server: Server;
let browser: Browser;
let page: Page;
let origin: string;
let console: string[];

beforeAll(async () => {
  server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url!, 'http://localhost');
    const file = new URL(`../dist/browser${pathname === '/' ? '/index.html' : pathname}`, import.meta.url);
    const body = await readFile(file).catch(() => undefined);
    const type = file.pathname.endsWith('.js') ? 'text/javascript' : 'text/html';
    response.writeHead(body ? 200 : 404, { 'content-type': type }).end(body ?? 'Not found');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://localhost:${(server.address() as AddressInfo).port}`;
  browser = await chromium.launch({ channel: 'chrome', args: ['--enable-features=WebMCP'] });
});
afterAll(async () => {
  await browser?.close();
  server?.close();
  server?.closeAllConnections();
});
beforeEach(async () => {
  page = await browser.newPage();
  console = [];
  page.on('console', (message) => console.push(message.text()));
  return () => page.close();
});

const tools = () =>
  page.evaluate<string[]>(
    'document.modelContext.getTools().then((tools) => tools.map(({ name }) => name).sort())',
  );

it('registers tools from the config and from a component', async () => {
  await page.goto(origin);
  await expect.poll(tools).toEqual(['add_to_cart', 'search_products']);
  expect(console).toEqual([]);
});

it('blocks a tool from a tag that loads after the app', async () => {
  await page.goto(`${origin}/?compromised`);
  await expect.poll(() => console.join()).toContain('[webmcp-lock] unknown-tool: "checkout"');
  expect(console.join()).toContain('/analytics.js');
  await expect.poll(tools).toEqual(['add_to_cart', 'search_products']);
});
