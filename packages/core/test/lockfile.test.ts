import Ajv from 'ajv/dist/2020.js';
import { expect, it } from 'vitest';
import schema from '../schema/webmcp.lock.schema.json';
import type { LockedTool, Lockfile } from '../src/index';

const hash = 'a'.repeat(64);
const tool: LockedTool = {
  name: 'add_to_cart',
  titleSha256: null,
  descriptionSha256: hash,
  inputSchemaSha256: hash,
  outputSchemaSha256: null,
  annotationsSha256: hash,
  exposedTo: [],
  allowedScripts: ['https://shop.example.com/assets/app-*.js'],
};
const lock: Lockfile = {
  version: 1,
  origin: 'https://shop.example.com',
  mode: 'enforce',
  reportUri: '/api/webmcp-violations',
  tools: [tool],
};
const validate = new Ajv({ strict: true, allowUnionTypes: true }).compile(schema);

it('accepts a complete lockfile', () => {
  expect(validate(lock), JSON.stringify(validate.errors)).toBe(true);
});

it('accepts a tool without a script allowlist, as hash-only packs need', () => {
  const { allowedScripts: _, ...hashOnly } = tool;
  expect(validate({ ...lock, tools: [hashOnly] }), JSON.stringify(validate.errors)).toBe(true);
});

const { descriptionSha256: _, ...withoutDescription } = tool;
it.each<[string, unknown]>([
  ['an unknown version', { ...lock, version: 2 }],
  ['an unknown mode', { ...lock, mode: 'off' }],
  ['an origin with a path', { ...lock, origin: 'https://shop.example.com/cart' }],
  ['a misspelled top-level key', { ...lock, reportURI: '/x' }],
  ['a truncated hash', { ...lock, tools: [{ ...tool, descriptionSha256: 'abc' }] }],
  ['a missing hash', { ...lock, tools: [withoutDescription] }],
  ['a name WebMCP would refuse', { ...lock, tools: [{ ...tool, name: 'add to cart' }] }],
  ['an empty script allowlist', { ...lock, tools: [{ ...tool, allowedScripts: [] }] }],
])('rejects %s', (_label, value) => {
  expect(validate(value)).toBe(false);
});
