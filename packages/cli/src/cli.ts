#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import type { Lockfile } from '@webmcp-lock/core';
import { buildLock } from './lock';
import { snapshot } from './snapshot';

const USAGE = `Usage: webmcp-lock snapshot <url...> [options]

Opens each page in Chrome and records its WebMCP tools in a lockfile. Tools that only
appear on other routes or after a user action are not recorded, so pass every URL that matters.

Options:
  -o, --out <file>     Lockfile to write or update (default: webmcp.lock.json)
      --origin <url>   Origin to lock, when the pages are served from a staging copy
      --settle <ms>    Quiet time that ends the recording of a page (default: 1000)
      --timeout <ms>   Limit for loading a page and for it to settle (default: 30000)
  -h, --help           Show this help`;

class UsageError extends Error {}

async function main(): Promise<void> {
  const { values, positionals } = readArgs();
  if (values.help) return console.log(USAGE);
  const [command, ...urls] = positionals;
  if (command !== 'snapshot') {
    throw new UsageError(command ? `Unknown command: ${command}` : 'No command given');
  }
  if (urls.length === 0) throw new UsageError('snapshot needs at least one URL');
  for (const url of urls) {
    if (!/^https?:$/.test(URL.parse(url)?.protocol ?? '')) throw new UsageError(`Not a web address: ${url}`);
  }
  const target = values.origin === undefined ? undefined : URL.parse(values.origin)?.origin;
  if (values.origin !== undefined && !target?.startsWith('http')) {
    throw new UsageError(`Not an origin: ${values.origin}`);
  }

  const previous = await readLock(values.out);
  const result = await snapshot(urls, {
    settleMs: readMs('settle', values.settle),
    timeoutMs: readMs('timeout', values.timeout),
  });
  const origin = target ?? result.origin;
  const registrations = result.registrations.map((registration) => ({
    ...registration,
    page: moveOrigin(registration.page, result.origin, origin),
    script: registration.script && moveOrigin(registration.script, result.origin, origin),
  }));
  const { lock, warnings } = await buildLock(registrations, origin, previous);

  for (const { name, page } of result.unguarded) {
    warnings.push(
      `"${name}" on ${page} did not go through registerTool, so the lock cannot cover it. It may be a declarative form tool.`,
    );
  }
  for (const other of result.otherOrigins) {
    warnings.push(`Frames from ${other} also register tools. They need a lockfile of their own.`);
  }
  if (lock.tools.length === 0) warnings.push('No tools were registered, so the lock allows none.');

  await writeFile(values.out, `${JSON.stringify(lock, null, 2)}\n`);
  for (const warning of new Set(warnings)) console.error(`Warning: ${warning}`);
  console.log(`Wrote ${lock.tools.length} tool(s) for ${origin} to ${values.out} (mode: ${lock.mode})`);
}

function readArgs() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        out: { type: 'string', short: 'o', default: 'webmcp.lock.json' },
        origin: { type: 'string' },
        settle: { type: 'string', default: '1000' },
        timeout: { type: 'string', default: '30000' },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
}

function readMs(name: string, value: string): number {
  if (!/^[1-9]\d*$/.test(value)) throw new UsageError(`--${name} must be a positive number of milliseconds`);
  return Number(value);
}

async function readLock(file: string): Promise<Lockfile | undefined> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
  let lock: Partial<Lockfile> | null = null;
  try {
    lock = JSON.parse(text);
  } catch {
    // Reported below, together with valid JSON that is something else.
  }
  if (lock?.version !== 1 || !Array.isArray(lock.tools)) {
    throw new Error(`${file} exists but is not a version 1 lockfile, so it was left alone`);
  }
  return lock as Lockfile;
}

function moveOrigin(url: string, from: string, to: string): string {
  return url.startsWith(`${from}/`) ? to + url.slice(from.length) : url;
}

main().catch((error: Error) => {
  // Playwright appends a call log that repeats the message.
  console.error(`Error: ${error.message.split('\nCall log:')[0]}`);
  if (error instanceof UsageError) console.error(`\n${USAGE}`);
  process.exitCode = error instanceof UsageError ? 2 : 1;
});
