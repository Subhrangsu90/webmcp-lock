import { hashMetadata, matchesScript, type LockedTool, type Lockfile } from '@webmcp-lock/core';
import type { Registration } from './registration';

export interface LockResult {
  lock: Lockfile;
  warnings: string[];
}

/**
 * Turns captured registrations into a lockfile with a stable order. Settings and script patterns
 * edited by hand in the previous lockfile are kept where they still apply.
 */
export async function buildLock(
  registrations: Registration[],
  origin: string,
  previous?: Lockfile,
): Promise<LockResult> {
  const warnings: string[] = [];
  const byName = Map.groupBy(registrations, (registration) => registration.name);
  const tools: LockedTool[] = [];
  for (const name of [...byName.keys()].sort()) {
    const group = byName.get(name)!;
    const definitions = new Map<string, Omit<LockedTool, 'allowedScripts'>>();
    for (const { metadata, exposedTo } of group) {
      const tool = {
        name,
        ...(await hashMetadata(metadata)),
        exposedTo: [...new Set(exposedTo)].sort(),
      };
      definitions.set(JSON.stringify(tool), tool);
    }
    if (definitions.size > 1) {
      const pages = [...new Set(group.map((registration) => registration.page))].join(', ');
      throw new Error(
        `"${name}" was registered with ${definitions.size} different definitions (${pages}). A lockfile can hold only one, so its metadata must not vary.`,
      );
    }
    const [tool] = definitions.values();
    const old = previous?.tools.find((candidate) => candidate.name === name);
    const allowedScripts = scriptsFor(name, group, old?.allowedScripts, warnings);
    tools.push({ ...tool!, ...(allowedScripts && { allowedScripts }) });
  }
  return {
    lock: {
      version: 1,
      origin,
      mode: previous?.mode ?? 'report-only',
      ...(previous?.reportUri !== undefined && { reportUri: previous.reportUri }),
      tools,
    },
    warnings,
  };
}

function scriptsFor(
  name: string,
  group: Registration[],
  oldPatterns: string[] | undefined,
  warnings: string[],
): string[] | undefined {
  const scripts = new Set<string>();
  for (const { script, page } of group) {
    if (script === null) {
      warnings.push(
        `"${name}" was registered by code without a URL, such as eval, so its lock entry cannot name a script.`,
      );
      return undefined;
    }
    if (script === page) {
      warnings.push(
        `"${name}" was registered by an inline script. Any other inline script on ${page} would also be accepted.`,
      );
    }
    scripts.add(script);
  }
  const found = [...scripts].sort();
  const kept = oldPatterns?.filter((pattern) => found.some((url) => matchesScript(pattern, url)));
  const covered = found.every((url) => kept?.some((pattern) => matchesScript(pattern, url)));
  return covered ? kept : found;
}
