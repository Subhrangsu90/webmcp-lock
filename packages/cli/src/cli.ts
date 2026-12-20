#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';
import { parseArgs, type ParseArgsOptionsConfig } from 'node:util';
import { buildShim } from './build';
import { buildLock } from './lock';
import { MissingLockError, readLock } from './lockfile';
import { snapshot, type Snapshot } from './snapshot';
import { describeDifferences } from './verify';

const USAGE = `Usage:
  webmcp-lock snapshot <url...> [options]   Record a site's WebMCP tools in a lockfile
  webmcp-lock verify <url...> [options]     Fail when a site differs from its lockfile
  webmcp-lock build [options]               Make the script that enforces a lockfile

snapshot and verify open each page in Chrome. Tools that only appear on other routes or after
a user action are not seen, so pass every URL that matters.
      --settle <ms>    Quiet time that ends the recording of a page (default: 1000)
      --timeout <ms>   Limit for loading a page and for it to settle (default: 30000)

snapshot
  -o, --out <file>     Lockfile to write or update (default: webmcp.lock.json)
      --origin <url>   Origin to lock, when the pages are served from a staging copy

verify exits with code 1 when something differs, so it can fail a CI build.
  -l, --lock <file>    Lockfile to compare with (default: webmcp.lock.json)

build writes one script to load first in <head>. Run it again after changing the lockfile.
  -l, --lock <file>    Lockfile to read (default: webmcp.lock.json)
  -o, --out <file>     Script to write (default: webmcp-lock.js)`;

const VISIT_OPTIONS = {
  settle: { type: 'string', default: '1000' },
  timeout: { type: 'string', default: '30000' },
} as const;

class UsageError extends Error {}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  if (command === '-h' || command === '--help') return console.log(USAGE);
  if (command === 'snapshot') return runSnapshot(args);
  if (command === 'verify') return runVerify(args);
  if (command === 'build') return runBuild(args);
  throw new UsageError(command ? `Unknown command: ${command}` : 'No command given');
}

async function runSnapshot(args: string[]): Promise<void> {
  const { values, positionals: urls } = readArgs(args, {
    out: { type: 'string', short: 'o', default: 'webmcp.lock.json' },
    origin: { type: 'string' },
    ...VISIT_OPTIONS,
  });
  checkUrls(urls);
  const target = values.origin === undefined ? undefined : URL.parse(values.origin)?.origin;
  if (values.origin !== undefined && !target?.startsWith('http')) {
    throw new UsageError(`Not an origin: ${values.origin}`);
  }
  const options = readVisitOptions(values);

  const previous = await readLock(values.out).catch((error) => {
    if (error instanceof MissingLockError) return undefined;
    throw error;
  });
  const result = await snapshot(urls, options);
  const origin = target ?? result.origin;
  const registrations = result.registrations.map((registration) => ({
    ...registration,
    page: moveOrigin(registration.page, result.origin, origin),
    script: registration.script && moveOrigin(registration.script, result.origin, origin),
  }));
  const { lock, warnings } = buildLock(registrations, origin, previous);

  for (const { name, page } of result.unguarded) {
    warnings.push(
      `"${name}" on ${page} did not go through registerTool, so the lock cannot cover it. It may be a declarative form tool.`,
    );
  }
  warnings.push(...describeOtherOrigins(result));
  if (lock.tools.length === 0) warnings.push('No tools were registered, so the lock allows none.');

  await writeFile(values.out, `${JSON.stringify(lock, null, 2)}\n`);
  for (const warning of new Set(warnings)) console.error(`Warning: ${warning}`);
  console.log(`Wrote ${lock.tools.length} tool(s) for ${origin} to ${values.out} (mode: ${lock.mode})`);
}

async function runVerify(args: string[]): Promise<void> {
  const { values, positionals: urls } = readArgs(args, {
    lock: { type: 'string', short: 'l', default: 'webmcp.lock.json' },
    ...VISIT_OPTIONS,
  });
  checkUrls(urls);
  const options = readVisitOptions(values);
  const lock = await readLock(values.lock);
  const result = await snapshot(urls, options);
  for (const warning of describeOtherOrigins(result)) console.error(`Warning: ${warning}`);
  const differences = describeDifferences(lock, result);
  if (differences.length === 0) {
    return console.log(`${lock.tools.length} tool(s) match ${values.lock}`);
  }
  for (const difference of differences) console.error(difference);
  console.error(
    `\n${differences.length} difference(s) from ${values.lock}. If they are intended, run snapshot and review the new lockfile.`,
  );
  process.exitCode = 1;
}

async function runBuild(args: string[]): Promise<void> {
  const { values, positionals } = readArgs(args, {
    lock: { type: 'string', short: 'l', default: 'webmcp.lock.json' },
    out: { type: 'string', short: 'o', default: 'webmcp-lock.js' },
  });
  if (positionals.length > 0) throw new UsageError(`Unexpected argument: ${positionals[0]}`);
  const lock = await readLock(values.lock);
  await writeFile(values.out, await buildShim(lock));
  console.log(`Wrote ${values.out} for ${lock.tools.length} tool(s) (mode: ${lock.mode})`);
}

function readArgs<const T extends ParseArgsOptionsConfig>(args: string[], options: T) {
  try {
    return parseArgs({ args, allowPositionals: true, options });
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
}

function checkUrls(urls: string[]): void {
  if (urls.length === 0) throw new UsageError('At least one URL is needed');
  for (const url of urls) {
    if (!/^https?:$/.test(URL.parse(url)?.protocol ?? '')) throw new UsageError(`Not a web address: ${url}`);
  }
}

function readVisitOptions(values: { settle: string; timeout: string }) {
  return {
    settleMs: readMs('settle', values.settle),
    timeoutMs: readMs('timeout', values.timeout),
  };
}

function describeOtherOrigins({ otherOrigins }: Snapshot): string[] {
  return otherOrigins.map(
    (origin) => `Frames from ${origin} also register tools. They need a lockfile of their own.`,
  );
}

function readMs(name: string, value: string): number {
  if (!/^[1-9]\d*$/.test(value)) throw new UsageError(`--${name} must be a positive number of milliseconds`);
  return Number(value);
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
