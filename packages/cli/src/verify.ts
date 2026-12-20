import { compileLock, findDifference, type Lockfile } from '@webmcp-lock/core';
import type { Snapshot } from './snapshot';

/** Every way the recorded pages differ from the lock, one line each. Empty when they match. */
export function describeDifferences(lock: Lockfile, live: Snapshot): string[] {
  const compiled = compileLock(lock);
  const lines = new Set<string>();
  for (const { name, metadata, exposedTo, script, page } of live.registrations) {
    const difference = findDifference(compiled, { name, metadata, exposedTo, script }, live.origin);
    if (difference) {
      lines.add(`${difference}: "${name}" from ${script ?? 'a script without a URL'} on ${page}`);
    }
  }
  for (const { name, page } of live.unguarded) {
    lines.add(`unguarded-tool: "${name}" on ${page} did not go through registerTool`);
  }
  const seen = new Set(live.registrations.map(({ name }) => name));
  for (const { name } of lock.tools) {
    if (!seen.has(name)) lines.add(`not-registered: "${name}" is locked but was not found on these pages`);
  }
  return [...lines].sort();
}
