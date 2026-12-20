import type { ToolMetadata } from './adapter';
import type { LockedTool } from './lockfile';
import { isArray, keys, sort, stringify } from './primordials';
import { sha256 } from './sha256';

export type MetadataHashes = Pick<
  LockedTool,
  'titleSha256' | 'descriptionSha256' | 'inputSchemaSha256' | 'outputSchemaSha256' | 'annotationsSha256'
>;

/** JSON without whitespace and with object keys sorted, so key order does not affect a hash. */
export function canonicalJson(value: unknown): string {
  if (typeof value !== 'object' || value === null) return stringify(value);
  let body = '';
  if (isArray(value)) {
    for (let i = 0; i < value.length; i++) body += (i ? ',' : '') + canonicalJson(value[i]);
    return `[${body}]`;
  }
  const names = sort(keys(value)) as string[];
  for (let i = 0; i < names.length; i++) {
    const name = names[i]!;
    const child = (value as Record<string, unknown>)[name];
    body += `${i ? ',' : ''}${stringify(name)}:${canonicalJson(child)}`;
  }
  return `{${body}}`;
}

/** Hashes the canonical JSON of each field; a field the tool does not have becomes null. */
export function hashMetadata(metadata: ToolMetadata | undefined): MetadataHashes {
  return {
    titleSha256: hash(metadata?.title),
    descriptionSha256: hash(metadata?.description),
    inputSchemaSha256: hash(metadata?.inputSchema),
    outputSchemaSha256: hash(metadata?.outputSchema),
    annotationsSha256: hash(metadata?.annotations),
  };
}

function hash(value: unknown): string | null {
  return value === undefined ? null : sha256(canonicalJson(value));
}
