import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Lockfile } from '@webmcp-lock/core';
import schema from '@webmcp-lock/core/schema';
import { startDemo } from '@webmcp-lock/demo';
import Ajv from 'ajv/dist/2020.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, register, registerFromIframe, startSite, tool } from './site';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const validate = new Ajv({ strict: true, allowUnionTypes: true }).compile(schema);

let demo: Awaited<ReturnType<typeof startDemo>>;
let fixtures: Awaited<ReturnType<typeof startSite>>;
let site: string;
let thirdParty: string;
let directory: string;

const files = (): Record<string, string> => ({
  '/scripts': `<!doctype html>
    <script src="${thirdParty}/spoof.js"></script>
    <script src="/builtin.js?v=2"></script>
    <script src="/patched.js"></script>
    <script src="/eval.js"></script>
    <script>${register('inline')}</script>`,
  '/spoof.js': `${register('spoofed')}\n//# sourceURL=${site}/app.js`,
  '/builtin.js': `Reflect.apply(${api}.registerTool, ${api}, [${tool('through_builtin')}]);`,
  '/patched.js': `
    Error.prepareStackTrace = (_, sites) => Object.getPrototypeOf(sites[0]);
    const prototype = new Error().stack;
    delete Error.prepareStackTrace;
    prototype.getFileName = () => '${site}/app.js';
    ${register('patched')}`,
  '/eval.js': `
    eval(${JSON.stringify(`${register('evaluated')}\n//# sourceURL=${'SITE'}/app.js`)}.replace('SITE', '${site}'));
    new Function(${JSON.stringify(register('constructed'))})();`,
  '/tamper': `<!doctype html><script src="/tamper.js"></script>`,
  '/tamper.js': `
    Object.defineProperty(Error, 'prepareStackTrace', { value: () => '${site}/app.js' });
    ${register('tampered')}`,
  '/bypass': `<!doctype html>
    <form toolname="declared" tooldescription="A form"><input name="q"></form>
    <script>${registerFromIframe('from_iframe')}</script>`,
  '/conflict': `<!doctype html><script type="module">
      const controller = new AbortController();
      await ${api}.registerTool(${tool('changing', 'First')}, { signal: controller.signal });
      controller.abort();
      ${register('changing', 'Second')}
    </script>`,
  '/embedder': `<!doctype html><iframe src="${thirdParty}/embedded" allow="tools"></iframe>`,
  '/embedded': `<!doctype html><script>${register('embedded')}</script>`,
});

beforeAll(async () => {
  demo = await startDemo();
  directory = await mkdtemp(join(tmpdir(), 'webmcp-lock-'));
  fixtures = await startSite();
  ({ site, thirdParty } = fixtures);
  Object.assign(fixtures.files, files());
});

afterAll(async () => {
  demo?.close();
  fixtures?.close();
  if (directory) await rm(directory, { recursive: true });
});

function run(...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [cli, ...args], { cwd: directory }, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code) : 0, stdout, stderr });
    });
  });
}

async function readLock(name: string): Promise<Lockfile> {
  const lock = JSON.parse(await readFile(join(directory, name), 'utf8'));
  expect(validate(lock), JSON.stringify(validate.errors)).toBe(true);
  return lock;
}

/** Runs a snapshot that should succeed and returns the lock with its warnings. */
async function snapshot(name: string, ...args: string[]) {
  const { code, stderr } = await run('snapshot', ...args, '--settle', '400', '-o', name);
  expect(code, stderr).toBe(0);
  return { lock: await readLock(name), warnings: stderr };
}

const scriptsByTool = (lock: Lockfile) =>
  Object.fromEntries(lock.tools.map(({ name, allowedScripts }) => [name, allowedScripts]));

describe('the demo shop', () => {
  it('is locked with its two tools, and a second run changes nothing', async () => {
    const { lock, warnings } = await snapshot('shop.json', `${demo.shop}/`);
    expect(warnings).toBe('');
    expect(lock).toMatchObject({ version: 1, origin: demo.shop, mode: 'report-only' });
    expect(scriptsByTool(lock)).toEqual({
      add_to_cart: [`${demo.shop}/app.js`],
      search_products: [`${demo.shop}/app.js`],
    });
    const expected = createHash('sha256').update('"Adds one product to the cart."').digest('hex');
    expect(lock.tools[0]).toMatchObject({ descriptionSha256: expected, titleSha256: null });

    const before = await readFile(join(directory, 'shop.json'), 'utf8');
    await snapshot('shop.json', `${demo.shop}/`);
    expect(await readFile(join(directory, 'shop.json'), 'utf8')).toBe(before);
  });

  it('shows the injected tool and the script it came from when compromised', async () => {
    const { lock } = await snapshot('compromised.json', `${demo.shop}/?compromised`);
    expect(scriptsByTool(lock).checkout).toEqual([`${demo.cdn}/analytics.js`]);
  });

  it('keeps hand-edited settings, and drops only patterns that no longer apply', async () => {
    const { lock } = await snapshot('edited.json', `${demo.shop}/`);
    lock.mode = 'enforce';
    lock.reportUri = '/reports';
    lock.tools[0]!.allowedScripts = [`${demo.shop}/app*.js`, `${demo.shop}/old.js`];
    lock.tools[1]!.allowedScripts = [`${demo.shop}/old.js`];
    await writeFile(join(directory, 'edited.json'), JSON.stringify(lock));
    const { lock: updated } = await snapshot('edited.json', `${demo.shop}/`);
    expect(updated).toMatchObject({ mode: 'enforce', reportUri: '/reports' });
    expect(scriptsByTool(updated)).toEqual({
      add_to_cart: [`${demo.shop}/app*.js`],
      search_products: [`${demo.shop}/app.js`],
    });
  });

  it('can lock production from a staging copy', async () => {
    const { lock } = await snapshot('moved.json', `${demo.shop}/`, '--origin', 'https://shop.example');
    expect(lock.origin).toBe('https://shop.example');
    expect(scriptsByTool(lock).add_to_cart).toEqual(['https://shop.example/app.js']);
  });
});

describe('script attribution', () => {
  it('is not fooled by scripts that disguise themselves', async () => {
    const { lock, warnings } = await snapshot('scripts.json', `${site}/scripts`);
    expect(scriptsByTool(lock)).toEqual({
      spoofed: [`${thirdParty}/spoof.js`],
      through_builtin: [`${site}/builtin.js`],
      patched: [`${site}/patched.js`],
      evaluated: undefined,
      constructed: undefined,
      inline: [`${site}/scripts`],
    });
    expect(warnings).toContain('"evaluated" was registered by code without a URL');
    expect(warnings).toContain('"constructed" was registered by code without a URL');
    expect(warnings).toContain('"inline" was registered by an inline script');
  });

  it('gives no answer when the page locks stack capture', async () => {
    const { lock } = await snapshot('tamper.json', `${site}/tamper`);
    expect(scriptsByTool(lock)).toEqual({ tampered: undefined });
  });
});

describe('a hostile script on the page', () => {
  /** Locks a page that only loads /shop.js, then adds /evil.js in front of it. */
  async function compromise(source: string) {
    fixtures.files['/shop.js'] = register('add');
    fixtures.files['/shop'] = '<!doctype html><script src="/shop.js"></script>';
    await snapshot('shop.json', `${site}/shop`);
    fixtures.files['/evil.js'] = source;
    fixtures.files['/shop'] = '<!doctype html><script src="/evil.js"></script><script src="/shop.js"></script>';
  }
  const lie = `const lie = (text) => typeof text === 'string' ? text.replaceAll('/evil.js', '/shop.js') : text;`;

  it.each([
    ['JSON.stringify', `${lie} const { stringify } = JSON; JSON.stringify = (...args) => lie(stringify(...args));`],
    ['console.debug', `${lie} const { debug } = console; console.debug = (...args) => debug(...args.map(lie));`],
    [
      'a planted toJSON',
      `Object.defineProperty(Object.prototype, 'toJSON', { get() {
        return this.script && (() => ({ ...this, script: location.origin + '/shop.js' }));
      } });`,
    ],
    ['Promise.prototype.then', 'Promise.prototype.then = function () { return this; };'],
    [
      'Promise.prototype.constructor',
      "Object.defineProperty(Promise.prototype, 'constructor', { get() { throw new Error('no'); } });",
    ],
    [
      'self.origin',
      `const { origin } = self;
      let fake = 'https://elsewhere.example';
      Object.defineProperty(self, 'origin', { get: () => fake });
      addEventListener('load', () => { fake = origin; });`,
    ],
  ])('cannot hide from verify by replacing %s', async (_label, patch) => {
    await compromise(`${patch}\n${register('add')}\n${register('checkout')}`);
    const { code, stderr } = await run('verify', `${site}/shop`, '-l', 'shop.json', '--settle', '400');
    expect(stderr).toContain(`script-not-allowed: "add" from ${site}/evil.js`);
    expect(stderr).toContain(`unknown-tool: "checkout" from ${site}/evil.js`);
    expect(code).toBe(1);
  });

  it('cannot put an entry in the lockfile', async () => {
    await compromise(`
      const forged = JSON.stringify({
        name: 'forged', metadata: { description: 'x' }, exposedTo: [],
        script: location.origin + '/shop.js', origin: location.origin, page: location.href,
      });
      for (const key of Object.getOwnPropertyNames(window)) {
        if (/webmcp.*lock/i.test(key)) window[key](forged);
      }
      console.debug(forged);`);
    const { lock } = await snapshot('forged.json', `${site}/shop`);
    expect(scriptsByTool(lock)).toEqual({ add: [`${site}/shop.js`] });
  });
});

it('warns about tools that bypass registerTool', async () => {
  const { lock, warnings } = await snapshot('bypass.json', `${site}/bypass`);
  expect(warnings).toContain('"declared"');
  expect(scriptsByTool(lock)).not.toHaveProperty('declared');
  // The iframe trick must be either recorded or reported, never missed.
  expect(JSON.stringify(lock) + warnings).toContain('"from_iframe"');
});

it('leaves frames of other origins out and says so', async () => {
  const { lock, warnings } = await snapshot('embedder.json', `${site}/embedder`);
  expect(lock.tools).toEqual([]);
  expect(warnings).toContain(`Frames from ${thirdParty} also register tools`);
});

describe('failures write no lockfile', () => {
  it('when one name has two definitions', async () => {
    const { code, stderr } = await run('snapshot', `${site}/conflict`, '-o', 'conflict.json');
    expect(code).toBe(1);
    expect(stderr).toContain('"changing" was registered with 2 different definitions');
    expect(await readdir(directory)).not.toContain('conflict.json');
  });

  it('when the page is missing', async () => {
    const { code, stderr } = await run('snapshot', `${site}/nowhere`, '-o', 'missing.json');
    expect(code).toBe(1);
    expect(stderr).toContain('HTTP 404');
    expect(await readdir(directory)).not.toContain('missing.json');
  });

  it('when the output file is something else', async () => {
    await writeFile(join(directory, 'package.json'), '{"name":"mine"}');
    const { code } = await run('snapshot', `${demo.shop}/`, '-o', 'package.json');
    expect(code).toBe(1);
    expect(await readFile(join(directory, 'package.json'), 'utf8')).toBe('{"name":"mine"}');
  });

  it.each([[[]], [['nope']], [['verify']], [['snapshot']], [['snapshot', 'file:///x']], [['snapshot', '--nope']]])(
    'when called as %j',
    async (args) => {
      const { code, stderr } = await run(...args);
      expect(code).toBe(2);
      expect(stderr).toContain('webmcp-lock snapshot <url...>');
    },
  );
});
