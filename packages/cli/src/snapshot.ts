import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, type BrowserContext, type Frame, type Page } from 'playwright-core';
import { fillPageScript } from './page-script';
import type { Registration } from './registration';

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
  // Page scripts can write to the console too, but they cannot know the secret.
  const secret = randomUUID();
  context.on('console', (message) => {
    const text = message.text();
    if (!text.startsWith(secret)) return;
    registrations.push(JSON.parse(text.slice(secret.length)) as Registration);
    lastChange = performance.now();
  });
  await context.addInitScript({
    content: await fillPageScript('capture.js', '__WEBMCP_LOCK_SECRET__', JSON.stringify(secret)),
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

  const origin = frameOrigin(page.mainFrame());
  return { origin, registrations, unguarded: await findUnguarded(page, origin, registrations) };
}

/** Worked out from the URL, because a script on the page can replace `self.origin`. */
function frameOrigin(frame: Frame): string {
  const origin = URL.parse(frame.url())?.origin ?? 'null';
  const parent = frame.parentFrame();
  // Frames without an address of their own, such as about:blank, belong to their parent.
  return origin === 'null' && parent ? frameOrigin(parent) : origin;
}

/** Compares what Chrome lists with what was captured, which reveals declarative tools. */
async function findUnguarded(page: Page, origin: string, registrations: Registration[]) {
  const unguarded: Snapshot['unguarded'] = [];
  for (const frame of page.frames()) {
    try {
      if (frameOrigin(frame) !== origin) continue;
      for (const { name, description } of await frame.webmcp.tools()) {
        const captured = registrations.some(
          (registration) =>
            registration.origin === origin &&
            registration.name === name &&
            (registration.metadata?.description ?? '') === description,
        );
        if (!captured) unguarded.push({ name, page: frame.url() });
      }
    } catch (error) {
      if (!frame.isDetached()) throw error;
    }
  }
  return unguarded;
}
