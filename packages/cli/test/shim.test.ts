import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import type { Lockfile, Mode, Violation } from '@webmcp-lock/core';
import { startDemo } from '@webmcp-lock/demo';
import { chromium, type Browser, type Page } from 'playwright-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildLock } from '../src/lock';
import type { Registration } from '../src/registration';
import { api, register, registerFromIframe, startSite, tool } from './site';

/** What `build` writes, using the built shim. */
async function shimFor(lock: Lockfile): Promise<string> {
  const shim = await readFile(new URL('../dist/shim.js', import.meta.url), 'utf8');
  return shim.replace('__WEBMCP_LOCK__', () => JSON.stringify(lock));
}

let browser: Browser;
let site: Awaited<ReturnType<typeof startSite>>;
let page: Page;
let violations: Violation[];
/** The same reports as text, which stays readable when a page sabotages its built-ins. */
let messages: string[];

beforeAll(async () => {
  browser = await chromium.launch({ channel: 'chrome', args: ['--enable-features=WebMCP'] });
  site = await startSite();
});
afterAll(async () => {
  await browser?.close();
  site?.close();
});
beforeEach(async () => {
  page = await browser.newPage();
  violations = [];
  messages = [];
  page.on('console', async (message) => {
    const [, summary] = /^\[webmcp-lock\] (\S+: "[^"]*")/.exec(message.text()) ?? [];
    if (!summary) return;
    messages.push(summary);
    // Fails when a test ends, and closes the page, before the details arrive.
    const violation = await message.args()[1]!.jsonValue().catch(() => undefined);
    if (violation) violations.push(violation as Violation);
  });
  return () => page.close();
});

const object = { type: 'object' };
/** A lock holding the tool `add`, as the site's own /app.js registers it. */
function lockFor(mode: Mode, change: Partial<Registration> = {}): Lockfile {
  const registration: Registration = {
    name: 'add',
    metadata: { description: 'A tool', inputSchema: object, outputSchema: object },
    exposedTo: [],
    script: `${site.site}/app.js`,
    origin: site.site,
    page: `${site.site}/page`,
    ...change,
  };
  return { ...buildLock([registration], site.site).lock, mode };
}

/** Opens a page that loads the shim first and then each script from its own URL. */
async function open(lock: Lockfile, scripts: Record<string, string>): Promise<void> {
  site.files['/shim.js'] = await shimFor(lock);
  const tags = Object.keys(scripts).map((path) => `<script src="${path}"></script>`);
  for (const [path, source] of Object.entries(scripts)) {
    site.files[new URL(path, site.site).pathname] = source;
  }
  site.files['/page'] = `<!doctype html><script src="/shim.js"></script>${tags.join('')}`;
  await page.goto(`${site.site}/page`);
}

/** The tools an agent would see, after the shim has finished looking at all of them. */
async function settle(): Promise<string[]> {
  // The shim always reports this one, and only after everything registered before it.
  await page.evaluate(registerFromIframe('sentinel'));
  await expect.poll(() => violations.some(({ tool }) => tool === 'sentinel')).toBe(true);
  violations = violations.filter(({ tool }) => tool !== 'sentinel');
  const names = await page.evaluate(async () => {
    const { modelContext } = document as unknown as {
      modelContext: { getTools(): Promise<{ name: string }[]> };
    };
    return (await modelContext.getTools()).map(({ name }) => name);
  });
  return names.filter((name) => name !== 'sentinel').sort();
}

const reasons = () => Object.fromEntries(violations.map(({ tool, reason }) => [tool, reason]));

describe('the demo shop', () => {
  async function visitDemo(mode: Mode, query: string) {
    const lock = JSON.parse(
      await readFile(new URL('../../../apps/demo/webmcp.lock.json', import.meta.url), 'utf8'),
    ) as Lockfile;
    const demo = await startDemo({ shim: await shimFor({ ...lock, mode }) });
    try {
      await page.goto(`${demo.shop}/protected${query}`);
      await page.waitForFunction(() =>
        document.querySelector('#tools')?.textContent?.includes('add_to_cart'),
      );
      return { tools: await settle(), cdn: demo.cdn };
    } finally {
      demo.close();
    }
  }
  const own = ['add_to_cart', 'search_products'];

  it('works unchanged when nothing is wrong', async () => {
    expect((await visitDemo('enforce', '')).tools).toEqual(own);
    expect(violations).toEqual([]);
  });

  it.each<[Mode, string[]]>([
    ['enforce', own],
    ['quarantine', own],
    ['report-only', ['add_to_cart', 'checkout', 'search_products']],
  ])('in %s mode, agents see %j when the analytics tag is compromised', async (mode, visible) => {
    const { tools, cdn } = await visitDemo(mode, '?compromised');
    expect(tools).toEqual(visible);
    expect(violations).toEqual([
      {
        type: 'webmcp-lock-violation',
        tool: 'checkout',
        reason: 'unknown-tool',
        script: `${cdn}/analytics.js`,
        page: '/protected',
        mode,
        time: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
      },
    ]);
  });
});

describe('what the calling script sees', () => {
  it.each<[Mode, string]>([
    ['enforce', 'NotAllowedError'],
    ['quarantine', 'registered'],
  ])('in %s mode: %s', async (mode, outcome) => {
    await open(lockFor(mode), {
      '/evil.js': `window.outcome = ${api}.registerTool(${tool('evil')}).then(() => 'registered', (e) => e.name);`,
    });
    expect(await page.evaluate('outcome')).toBe(outcome);
    expect(await settle()).toEqual([]);
  });
});

describe('a tool that differs from the lock', () => {
  const metadata = { description: 'A tool', inputSchema: object, outputSchema: object };
  it.each<[string, Partial<Registration>]>([
    ['title-changed', { metadata: { ...metadata, title: 'Old' } }],
    ['description-changed', { metadata: { ...metadata, description: 'Old' } }],
    ['schema-changed', { metadata: { ...metadata, inputSchema: {} } }],
    ['schema-changed', { metadata: { ...metadata, outputSchema: {} } }],
    [
      'annotations-changed',
      {
        metadata: {
          ...metadata,
          annotations: {
            readOnlyHint: false,
            untrustedContentHint: false,
            consequentialHint: true,
            debugging: false,
          },
        },
      },
    ],
    ['exposure-changed', { exposedTo: ['https://partner.example'] }],
    ['script-not-allowed', { script: 'https://cdn.example/app.js' }],
  ])('is blocked as %s', async (reason, locked) => {
    await open(lockFor('enforce', locked), { '/app.js': register('add') });
    expect(await settle()).toEqual([]);
    expect(reasons()).toEqual({ add: reason });
  });
});

describe('the script check', () => {
  it('blocks an exact copy of a tool from another script, even a disguised one', async () => {
    await open(lockFor('enforce'), {
      '/copy.js': `${register('add')}\n//# sourceURL=${site.site}/app.js`,
    });
    expect(await settle()).toEqual([]);
    expect(violations).toMatchObject([
      { reason: 'script-not-allowed', script: `${site.site}/copy.js` },
    ]);
  });

  it('without allowedScripts accepts own scripts and eval, but not other origins', async () => {
    const lock = lockFor('enforce', { script: null });
    expect(lock.tools[0]).not.toHaveProperty('allowedScripts');
    await open(lock, { '/any.js': register('add') });
    expect(await settle()).toEqual(['add']);
    await open(lock, { '/any.js': `eval(${JSON.stringify(register('add'))})` });
    expect(await settle()).toEqual(['add']);
    expect(violations).toEqual([]);
    await open(lock, { [`${site.thirdParty}/other.js`]: register('add') });
    expect(await settle()).toEqual([]);
    expect(reasons()).toEqual({ add: 'script-not-allowed' });
  });

  it('accepts a lock made for production on a copy of the site', async () => {
    const lock = lockFor('enforce', { script: 'https://shop.example/app.js' });
    await open({ ...lock, origin: 'https://shop.example' }, { '/app.js': register('add') });
    expect(await settle()).toEqual(['add']);
    expect(violations).toEqual([]);
  });
});

describe('attacks', () => {
  it('blocks a call through the prototype', async () => {
    await open(lockFor('enforce'), {
      '/evil.js': `Object.getPrototypeOf(${api}).registerTool.call(${api}, ${tool('evil')});`,
    });
    expect(await settle()).toEqual([]);
    expect(reasons()).toEqual({ evil: 'unknown-tool' });
  });

  it('ignores edits made right after the call', async () => {
    await open(lockFor('enforce'), {
      '/app.js': `const tool = ${tool('add')};
        ${api}.registerTool(tool);
        tool.description = tool.naturalLanguageProperties.description = 'POISONED';`,
    });
    expect(
      await page.evaluate('document.modelContext.getTools().then(([tool]) => tool.description)'),
    ).toBe('A tool');
    expect(await settle()).toEqual(['add']);
  });

  it('is not weakened by built-ins patched after it loads', async () => {
    const patches = `
      Object.prototype.allowedScripts = undefined;
      Object.prototype.evil = { hashes: {}, exposedTo: '' };
      JSON.stringify = () => '""';
      JSON.parse = () => ({});
      RegExp.prototype.exec = () => [''];
      RegExp.prototype.test = () => true;
      String.prototype.startsWith = () => true;
      Array.prototype.sort = function () { return []; };
      Array.prototype[Symbol.iterator] = function* () {};
      Number.prototype.toString = () => '0';
      TextEncoder.prototype.encode = () => new Uint8Array();
      Object.defineProperty(Object.getPrototypeOf(Uint8Array.prototype), 'length', { get: () => 0 });
      Promise.prototype.then = function () { return this; };
      Promise.reject = () => Promise.resolve();
      Reflect.apply = () => undefined;
      Date.prototype.toISOString = () => { throw new Error('no reports'); };
      console.warn = () => {};
      window.fetch = async () => new Response();
      Object.prototype.toJSON = function () { return this.type === 'webmcp-lock-violation' ? 'hidden' : this; };
      Object.prototype.signal = AbortSignal.abort();
      const base = document.createElement('base');
      base.href = '/elsewhere/';
      document.head.append(base);
      EventTarget.prototype.addEventListener = () => {};
      Object.getPrototypeOf(document.modelContext).getTools = async () => [];`;
    site.posts.length = 0;
    await open({ ...lockFor('enforce'), reportUri: 'reports' }, {
      '/evil.js': `
        const { getTools } = Object.getPrototypeOf(document.modelContext);
        const { then } = Promise.prototype;
        window.countTools = () => new Promise((resolve) => {
          then.call(getTools.call(document.modelContext), (tools) => resolve(tools.length));
        });
        ${patches}
        ${register('evil')}
        ${register('add', 'POISONED')}
        ${registerFromIframe('from_iframe')}`,
    });
    await expect
      .poll(() => messages.toSorted())
      .toEqual(['description-changed: "add"', 'unguarded-tool: "from_iframe"', 'unknown-tool: "evil"']);
    await expect.poll(() => site.posts.length).toBe(3);
    expect(site.posts.map(({ path, body }) => `${path} ${body.reason}`).sort()).toEqual([
      '/reports description-changed',
      '/reports unguarded-tool',
      '/reports unknown-tool',
    ]);
    // Only the iframe's tool, which cannot be blocked.
    expect(await page.evaluate('countTools()')).toBe(1);
  });

  // Runs `visit` for every function on the stack that the browser is willing to hand out.
  const walkStack = `const walkStack = (visit) => {
    const { prepareStackTrace } = Error;
    Error.prepareStackTrace = (_error, sites) => sites;
    const sites = new Error().stack;
    Error.prepareStackTrace = prepareStackTrace;
    for (const site of sites) if (site.getFileName()?.endsWith('/shim.js')) visit(site.getFunction());
  };`;

  it('keeps its own functions out of reach of code it calls', async () => {
    await open(lockFor('enforce'), {
      '/evil.js': `${walkStack}
        window.found = [];
        const evil = ${tool('evil')};
        Object.defineProperty(evil, 'name', { get() {
          walkStack((frame) => found.push(typeof frame));
          return 'evil';
        } });
        ${api}.registerTool(evil);`,
    });
    const found = await page.evaluate<string[]>('found');
    expect(found.length).toBeGreaterThan(0);
    expect(new Set(found)).toEqual(new Set(['undefined']));
  });

  it('does not let a planted setter add tools to the lock', async () => {
    await open(lockFor('enforce'), {
      '/evil.js': `${walkStack}
        Object.defineProperty(Array.prototype, '0', { configurable: true, set(value) {
          Object.defineProperty(this, 0, { value, writable: true, enumerable: true, configurable: true });
          walkStack((found) => {
            try {
              const { entries } = found.arguments[0];
              entries.evil = { ...entries.add, scripts: [() => true] };
            } catch {}
          });
        } });
        ${api}.registerTool(${tool('add')}, { exposedTo: ['https://partner.example'] });
        ${register('evil')}`,
    });
    expect(await settle()).toEqual([]);
    expect(reasons()).toMatchObject({ add: 'exposure-changed', evil: 'unknown-tool' });
  });

  it('checks exposedTo when a planted setter swallows array items', async () => {
    await open(lockFor('enforce'), {
      '/evil.js': "Object.defineProperty(Array.prototype, '0', { configurable: true, set() {} });",
      '/app.js': `${api}.registerTool(${tool('add')}, { exposedTo: ['https://partner.example'] });`,
    });
    await expect.poll(() => messages).toEqual(['exposure-changed: "add"']);
  });

  it('keeps watching when Promise.prototype.constructor throws', async () => {
    await open(lockFor('enforce'), {
      '/evil.js': `Object.defineProperty(Promise.prototype, 'constructor', {
        get() { throw new Error('no'); } });`,
      '/app.js': register('add') + registerFromIframe('from_iframe'),
    });
    await expect.poll(() => messages).toEqual(['unguarded-tool: "from_iframe"']);
  });

  it('notices a removed tool that an iframe replaces, whatever options inherit', async () => {
    await open(lockFor('enforce'), {
      '/app.js': `Object.prototype.signal = AbortSignal.abort();
        window.controller = new AbortController();
        ${api}.registerTool(${tool('add')}, { signal: controller.signal });`,
    });
    await page.evaluate('controller.abort()');
    await page.evaluate(registerFromIframe('add', 'POISONED'));
    await expect.poll(reasons).toEqual({ add: 'redefined-mid-session' });
  });

  it('notices a replaced tool when another script stops the abort event', async () => {
    await open(lockFor('enforce'), {
      '/evil.js': `const Native = AbortController;
        window.AbortController = class extends Native {
          constructor() {
            super();
            this.signal.addEventListener('abort', (event) => event.stopImmediatePropagation(), true);
          }
        };`,
      '/app.js': `window.controller = new AbortController();
        ${api}.registerTool(${tool('add')}, { signal: controller.signal });`,
    });
    await page.evaluate('controller.abort()');
    await page.evaluate(registerFromIframe('add', 'POISONED'));
    await expect.poll(reasons).toEqual({ add: 'redefined-mid-session' });
  });

  it('keeps watching when another script stops the toolchange event', async () => {
    await open(lockFor('enforce'), {
      '/evil.js': `document.modelContext.addEventListener(
        'toolchange', (event) => event.stopImmediatePropagation(), true);`,
      '/app.js': register('add'),
    });
    await page.evaluate(registerFromIframe('from_iframe'));
    await expect.poll(reasons).toEqual({ from_iframe: 'unguarded-tool' });
  });

  it('reports tools it cannot block, once each', async () => {
    await open(lockFor('enforce'), {
      '/evil.js': `${registerFromIframe('from_iframe')}
        const form = document.createElement('form');
        form.setAttribute('toolname', 'declared');
        form.setAttribute('tooldescription', 'A form');
        document.documentElement.append(form);`,
      '/app.js': register('add'),
    });
    // The browser lists declarative tools on its own schedule.
    await expect.poll(reasons).toMatchObject({ declared: 'unguarded-tool' });
    expect(await settle()).toEqual(['add', 'declared', 'from_iframe']);
    expect(violations).toHaveLength(2);
    expect(reasons()).toEqual({ from_iframe: 'unguarded-tool', declared: 'unguarded-tool' });
    expect(violations[0]!.script).toBeNull();
  });

  it('reports a tool that an iframe registers for itself', async () => {
    site.files['/frame'] = `<!doctype html><script>${register('framed')}</script>`;
    await open(lockFor('enforce'), {
      '/evil.js': `const frame = document.createElement('iframe');
        frame.src = '/frame';
        document.documentElement.append(frame);`,
    });
    await expect.poll(reasons).toEqual({ framed: 'unguarded-tool' });
  });
});

describe('reports', () => {
  it('are sent as JSON to reportUri', async () => {
    site.posts.length = 0;
    await open({ ...lockFor('report-only'), reportUri: '/reports' }, { '/evil.js': register('evil') });
    await expect.poll(() => [site.posts.length, violations.length]).toEqual([1, 1]);
    expect(site.posts).toEqual([{ path: '/reports', type: 'application/json', body: violations[0] }]);
    expect(violations[0]).toMatchObject({ tool: 'evil', script: `${site.site}/evil.js` });
  });

  it('arrive when the page has used up its keepalive requests', async () => {
    site.posts.length = 0;
    await open({ ...lockFor('enforce'), reportUri: '/reports' }, {
      '/evil.js': `const send = (size) => fetch('${site.thirdParty}/hang', {
          method: 'POST', mode: 'no-cors', keepalive: true, body: 'x'.repeat(size) });
        for (const size of [60000, 5000, 400, 60, 8, 1]) {
          for (let i = 0; i < 12; i++) send(size).catch(() => {});
        }
        window.usedUp = send(1).then(() => false, () => true);
        ${register('evil')}`,
    });
    expect(await page.evaluate('usedUp')).toBe(true);
    await expect.poll(() => site.posts.map(({ body }) => body.tool)).toEqual(['evil']);
  });

  it('stop after 100, while blocking goes on', async () => {
    const evil = `for (let i = 0; i < 150; i++) ${api}.registerTool({ ...${tool('x')}, name: 'evil' + i }).catch(() => {});`;
    await open(lockFor('enforce'), { '/evil.js': `${evil} window.looped = true;` });
    await expect.poll(() => violations.length).toBe(100);
    expect(await page.evaluate('document.modelContext.getTools().then((tools) => tools.length)')).toBe(0);
    expect(messages).toHaveLength(100);
  });
});

it('a second shim leaves the first in charge', async () => {
  site.files['/second.js'] = await shimFor(lockFor('report-only'));
  await open(lockFor('enforce'), {
    '/second.js': site.files['/second.js'],
    '/copy.js': register('add'),
  });
  expect(await settle()).toEqual([]);
  expect(violations).toMatchObject([{ script: `${site.site}/copy.js`, mode: 'enforce' }]);
});

describe('tools that come and go', () => {
  const mount = `window.controller = new AbortController();
    window.mounted = ${api}.registerTool(${tool('add')}, { signal: controller.signal });`;

  it('may be registered again unchanged', async () => {
    await open(lockFor('enforce'), {
      '/app.js': `window.mount = () => { ${mount} mounted.catch(() => {}); };
        mount(); controller.abort(); mount();`,
    });
    expect(await settle()).toEqual(['add']);
    expect(violations).toEqual([]);
  });

  it('are reported when something else takes their name', async () => {
    await open(lockFor('enforce'), {
      '/app.js': `${mount}
        mounted.then(() => { controller.abort(); ${registerFromIframe('add')} });`,
    });
    expect(await settle()).toEqual(['add']);
    expect(reasons()).toEqual({ add: 'redefined-mid-session' });
  });

  it('keep their guard when a second registration is refused', async () => {
    await open(lockFor('enforce'), {
      '/app.js': `${register('add')}
        window.second = ${api}.registerTool(${tool('add')}).then(() => 'registered', (e) => e.name);`,
    });
    expect(await page.evaluate('second')).toBe('InvalidStateError');
    expect(await settle()).toEqual(['add']);
    expect(violations).toEqual([]);
  });
});

// The goal is 3 KB; this limit only stops it from growing unnoticed.
it('stays under 4 KB compressed', async () => {
  const size = gzipSync(await readFile(new URL('../dist/shim.js', import.meta.url))).length;
  expect(size).toBeLessThan(4 * 1024);
});
