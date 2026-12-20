import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { BINDING, type Registration } from './registration';

export interface SnapshotOptions {
  /** How long the page must go without a new registration before it counts as finished. */
  settleMs: number;
  /** Limit for loading one page, and again for waiting until it settles. */
  timeoutMs: number;
}

export interface Snapshot {
  origin: string;
  registrations: Registration[];
  /** Tools an agent can see that never went through `registerTool` in their own page. */
  unguarded: { name: string; page: string }[];
  /** Other origins whose frames registered tools. Each needs its own lockfile. */
  otherOrigins: string[];
}

/** Visits each URL in Chrome and records every tool registered in any frame. */
export async function snapshot(urls: string[], options: SnapshotOptions): Promise<Snapshot> {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-features=WebMCP'] });
  try {
    const all: Registration[] = [];
    let origin: string | undefined;
    const unguarded: Snapshot['unguarded'] = [];
    for (const url of urls) {
      const context = await browser.newContext();
      const visit = await visitPage(context, url, options);
      origin ??= visit.origin;
      if (visit.origin !== origin) {
        throw new Error(`All pages must share one origin, but found ${origin} and ${visit.origin}`);
      }
      all.push(...visit.registrations);
      unguarded.push(...visit.unguarded);
      await context.close();
    }
    const registrations = all.filter((registration) => registration.origin === origin);
    const others = all.filter((registration) => registration.origin !== origin);
    return {
      origin: origin!,
      registrations,
      unguarded,
      otherOrigins: [...new Set(others.map((registration) => registration.origin))].sort(),
    };
  } finally {
    await browser.close();
  }
}

async function visitPage(context: BrowserContext, url: string, options: SnapshotOptions) {
  const registrations: Registration[] = [];
  let lastChange = performance.now();
  await context.exposeBinding(BINDING, (_source, json: string) => {
    registrations.push(JSON.parse(json) as Registration);
    lastChange = performance.now();
  });
  await context.addInitScript({
    content: await readFile(new URL('./capture.js', import.meta.url), 'utf8'),
  });

  const page = await context.newPage();
  const response = await page.goto(url, { waitUntil: 'load', timeout: options.timeoutMs });
  if (response && !response.ok()) throw new Error(`${url} answered with HTTP ${response.status()}`);
  if (!(await page.evaluate(() => 'modelContext' in document || 'toolManager' in window))) {
    throw new Error(
      `WebMCP is not available on ${page.url()}. It needs HTTPS or localhost, and a Chrome version that supports it.`,
    );
  }

  lastChange = performance.now();
  const deadline = lastChange + options.timeoutMs;
  for (let wait = options.settleMs; wait > 0; wait = lastChange + options.settleMs - performance.now()) {
    if (performance.now() > deadline) {
      throw new Error(`${url} kept registering tools for ${options.timeoutMs} ms without settling`);
    }
    await sleep(wait);
  }

  const origin = await page.evaluate(() => self.origin);
  return { origin, registrations, unguarded: await findUnguarded(page, origin, registrations) };
}

/** Compares what Chrome lists with what was captured, which reveals declarative tools. */
async function findUnguarded(page: Page, origin: string, registrations: Registration[]) {
  const unguarded: Snapshot['unguarded'] = [];
  for (const frame of page.frames()) {
    try {
      if ((await frame.evaluate(() => self.origin)) !== origin) continue;
      for (const { name, description } of await frame.webmcp.tools()) {
        const captured = registrations.some(
          (registration) =>
            registration.name === name && (registration.metadata?.description ?? '') === description,
        );
        if (!captured) unguarded.push({ name, page: frame.url() });
      }
    } catch (error) {
      if (!frame.isDetached()) throw error;
    }
  }
  return unguarded;
}
