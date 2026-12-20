import type { ToolMetadata } from './adapter';
import type { LockedTool } from './lockfile';

// Captured at load, so page scripts that patch these later cannot influence a hash.
const { stringify } = JSON;
const { apply } = Reflect;
const { isArray } = Array;
const { keys } = Object;
const { sort } = Array.prototype;
const { encode } = TextEncoder.prototype;
const { toString } = Number.prototype;
const { subtle } = crypto;
const { digest } = subtle;
const Bytes = Uint8Array;
const encoder = new TextEncoder();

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
  const names = apply(sort, keys(value), []) as string[];
  for (let i = 0; i < names.length; i++) {
    const name = names[i]!;
    const child = (value as Record<string, unknown>)[name];
    body += `${i ? ',' : ''}${stringify(name)}:${canonicalJson(child)}`;
  }
  return `{${body}}`;
}

/** Hashes the canonical JSON of each field; a field the tool does not have becomes null. */
export async function hashMetadata(metadata: ToolMetadata | undefined): Promise<MetadataHashes> {
  return {
    titleSha256: await hash(metadata?.title),
    descriptionSha256: await hash(metadata?.description),
    inputSchemaSha256: await hash(metadata?.inputSchema),
    outputSchemaSha256: await hash(metadata?.outputSchema),
    annotationsSha256: await hash(metadata?.annotations),
  };
}

async function hash(value: unknown): Promise<string | null> {
  if (value === undefined) return null;
  const data = apply(encode, encoder, [canonicalJson(value)]);
  const bytes = new Bytes(await apply(digest, subtle, ['SHA-256', data]));
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i]!;
    hex += (byte < 16 ? '0' : '') + apply(toString, byte, [16]);
  }
  return hex;
}
