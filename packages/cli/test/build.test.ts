import { execFile } from 'node:child_process';
import { copyFile, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, expect, it } from 'vitest';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const demoLock = fileURLToPath(new URL('../../../apps/demo/webmcp.lock.json', import.meta.url));
let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'webmcp-lock-'));
  return () => rm(directory, { recursive: true });
});

function build(...args: string[]): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [cli, 'build', ...args], { cwd: directory }, (error, _, stderr) => {
      resolve({ code: error ? Number(error.code) : 0, stderr });
    });
  });
}

it('writes a script with the lockfile inside', async () => {
  await copyFile(demoLock, join(directory, 'webmcp.lock.json'));
  expect(await build()).toEqual({ code: 0, stderr: '' });
  const script = await readFile(join(directory, 'webmcp-lock.js'), 'utf8');
  expect(script).toContain('"search_products"');
  expect(script).not.toContain('__WEBMCP_LOCK__');
  expect(() => new Function(script)).not.toThrow();
});

it('escapes the lockfile for inline use', async () => {
  const lock = JSON.parse(await readFile(demoLock, 'utf8'));
  const changed = JSON.stringify({ ...lock, reportUri: '/</script>' });
  await writeFile(join(directory, 'webmcp.lock.json'), changed);
  expect((await build()).code).toBe(0);
  expect(await readFile(join(directory, 'webmcp-lock.js'), 'utf8')).not.toContain('</script>');
});

it.each<[string, (lock: any) => unknown, string]>([
  ['a misspelled mode', (lock) => ({ ...lock, mode: 'enforced' }), '/mode must be equal to one of'],
  ['a broken report address', (lock) => ({ ...lock, reportUri: 'http://' }), 'reportUri that is not a URL'],
  ['a repeated tool', (lock) => ({ ...lock, tools: [lock.tools[0], lock.tools[0]] }), 'more than once'],
])('refuses a lockfile with %s', async (_label, change, message) => {
  const lock = change(JSON.parse(await readFile(demoLock, 'utf8')));
  await writeFile(join(directory, 'webmcp.lock.json'), JSON.stringify(lock));
  const { code, stderr } = await build();
  expect(code).toBe(1);
  expect(stderr).toContain(message);
  expect(await readdir(directory)).toEqual(['webmcp.lock.json']);
});

it('says so when there is no lockfile', async () => {
  expect(await build()).toMatchObject({ code: 1, stderr: expect.stringContaining('does not exist') });
});
