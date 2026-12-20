import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Lockfile } from '@webmcp-lock/core';
import { startDemo } from '@webmcp-lock/demo';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { register, startSite } from './site';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const demoLock = new URL('../../../apps/demo/webmcp.lock.json', import.meta.url);

let directory: string;
let demo: Awaited<ReturnType<typeof startDemo>>;
let site: Awaited<ReturnType<typeof startSite>>;

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'webmcp-lock-'));
  await run('build', '-l', fileURLToPath(demoLock), '-o', 'shim.js');
  demo = await startDemo({ shim: await readFile(join(directory, 'shim.js'), 'utf8') });
  site = await startSite();
});
afterAll(async () => {
  demo?.close();
  site?.close();
  if (directory) await rm(directory, { recursive: true });
});

function run(...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [cli, ...args], { cwd: directory }, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code) : 0, stdout, stderr });
    });
  });
}

/** Verifies a page against the demo's lockfile, optionally changed first. */
async function verify(url: string, change: (lock: Lockfile) => void = () => {}) {
  const lock = JSON.parse(await readFile(demoLock, 'utf8')) as Lockfile;
  change(lock);
  await writeFile(join(directory, 'webmcp.lock.json'), JSON.stringify(lock));
  return run('verify', url, '--settle', '400');
}

describe('verify', () => {
  // The demo runs on another port than the one in its lockfile, like a staging copy would.
  it.each(['/', '/protected'])('passes when %s matches the lockfile', async (path) => {
    const { code, stdout, stderr } = await verify(`${demo.shop}${path}`);
    expect(stderr).toBe('');
    expect(stdout).toContain('2 tool(s) match webmcp.lock.json');
    expect(code).toBe(0);
  });

  it.each(['/', '/protected'])('fails when a compromised tag adds a tool to %s', async (path) => {
    const { code, stderr } = await verify(`${demo.shop}${path}?compromised`);
    expect(code).toBe(1);
    expect(stderr).toContain(
      `unknown-tool: "checkout" from ${demo.cdn}/analytics.js on ${demo.shop}${path}\n`,
    );
    expect(stderr).toContain('1 difference(s)');
  });

  it('fails when a description changed', async () => {
    const { code, stderr } = await verify(`${demo.shop}/`, (lock) => {
      lock.tools[0]!.descriptionSha256 = '0'.repeat(64);
    });
    expect(code).toBe(1);
    expect(stderr).toContain('description-changed: "add_to_cart"');
  });

  it('fails when a locked tool is gone', async () => {
    const { code, stderr } = await verify(`${demo.shop}/`, (lock) => {
      lock.tools.push({ ...lock.tools[0]!, name: 'retired' });
    });
    expect(code).toBe(1);
    expect(stderr).toContain('not-registered: "retired"');
  });

  it('fails for a declarative tool, which the lock cannot cover', async () => {
    site.files['/'] = `<!doctype html>
      <form toolname="declared" tooldescription="A form"><input name="q"></form>
      <script>${register('add')}</script>`;
    const { code, stderr } = await verify(`${site.site}/`);
    expect(code).toBe(1);
    expect(stderr).toContain('unguarded-tool: "declared"');
  });

  it('fails clearly without a lockfile', async () => {
    const { code, stderr } = await run('verify', `${demo.shop}/`, '-l', 'none.json');
    expect(code).toBe(1);
    expect(stderr).toContain('none.json does not exist');
  });
});

it('snapshot records a protected page as if it had no shim', async () => {
  for (const [path, out] of [['/', 'open.json'], ['/protected', 'guarded.json']] as const) {
    const { code, stderr } = await run('snapshot', `${demo.shop}${path}?compromised`, '--settle', '400', '-o', out);
    expect(code, stderr).toBe(0);
  }
  const [open, guarded] = await Promise.all(
    ['open.json', 'guarded.json'].map((file) => readFile(join(directory, file), 'utf8')),
  );
  expect(guarded).toBe(open);
});
