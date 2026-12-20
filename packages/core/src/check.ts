import { toOrigins, type ToolMetadata } from './adapter';
import { hashMetadata, type MetadataHashes } from './hash';
import type { Lockfile } from './lockfile';
import { scriptMatcher } from './match';
import { create, slice, startsWith } from './primordials';

/** How a tool can differ from its lock entry. */
export type Difference =
  | 'unknown-tool'
  | 'title-changed'
  | 'description-changed'
  | 'schema-changed'
  | 'annotations-changed'
  | 'exposure-changed'
  | 'script-not-allowed';

interface Entry {
  hashes: MetadataHashes;
  exposedTo: string;
  scripts: ((url: string) => boolean)[] | undefined;
}

export type Dictionary<T> = Record<string, T | undefined>;

/** A lockfile prepared for fast checks that page scripts cannot influence. */
export interface CompiledLock {
  origin: string;
  entries: Dictionary<Entry>;
}

export interface ToolUse {
  name: string;
  metadata: ToolMetadata | undefined;
  exposedTo: string[] | undefined;
  script: string | null;
}

const HASHES: [keyof MetadataHashes, Difference][] = [
  ['titleSha256', 'title-changed'],
  ['descriptionSha256', 'description-changed'],
  ['inputSchemaSha256', 'schema-changed'],
  ['outputSchemaSha256', 'schema-changed'],
  ['annotationsSha256', 'annotations-changed'],
];

/** Without a prototype, so nothing planted on Object.prototype looks like an entry. */
export function dictionary<T>(): Dictionary<T> {
  return create(null);
}

export function compileLock(lock: Lockfile): CompiledLock {
  const entries = dictionary<Entry>();
  for (const tool of lock.tools) {
    entries[tool.name] = {
      hashes: { ...tool },
      exposedTo: toOrigins(tool.exposedTo).join(),
      scripts: tool.allowedScripts?.map(scriptMatcher),
    };
  }
  return { origin: lock.origin, entries };
}

/** The first way a tool registered on `pageOrigin` differs from the lock, if any. */
export function findDifference(
  lock: CompiledLock,
  tool: ToolUse,
  pageOrigin: string,
): Difference | undefined {
  const entry = lock.entries[tool.name];
  if (!entry) return 'unknown-tool';
  const changed = findMetadataDifference(lock, tool.name, tool.metadata);
  if (changed) return changed;
  const origins = toOrigins(tool.exposedTo);
  let exposedTo = '';
  for (let i = 0; i < origins.length; i++) exposedTo += (i ? ',' : '') + origins[i];
  if (entry.exposedTo !== exposedTo) return 'exposure-changed';
  return scriptAllowed(lock.origin, entry, tool.script, pageOrigin) ? undefined : 'script-not-allowed';
}

/** Like {@link findDifference}, for a tool of which only the metadata is known. */
export function findMetadataDifference(
  lock: CompiledLock,
  name: string,
  metadata: ToolMetadata | undefined,
): Difference | undefined {
  const entry = lock.entries[name];
  if (!entry) return 'unknown-tool';
  const hashes = hashMetadata(metadata);
  for (let i = 0; i < HASHES.length; i++) {
    const key = HASHES[i]![0];
    if (entry.hashes[key] !== hashes[key]) return HASHES[i]![1];
  }
  return undefined;
}

function scriptAllowed(
  lockOrigin: string,
  { scripts }: Entry,
  script: string | null,
  pageOrigin: string,
): boolean {
  const sameOrigin = script !== null && startsWith(script, `${pageOrigin}/`);
  if (!scripts) return script === null || sameOrigin;
  if (script === null) return false;
  // Lets a lock made for production also work on a staging or local copy of the site.
  const url = sameOrigin ? lockOrigin + slice(script, pageOrigin.length) : script;
  for (let i = 0; i < scripts.length; i++) if (scripts[i]!(url)) return true;
  return false;
}
