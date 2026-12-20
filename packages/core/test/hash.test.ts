import { expect, it } from 'vitest';
import { canonicalJson, hashMetadata, matchesScript } from '../src/index';

// Expected values come from sha256sum, not from this code.
it('hashes the canonical JSON of each field and marks missing ones as null', async () => {
  const inputSchema = { type: 'object', properties: { b: { type: 'string' }, a: { enum: [2, 1] } } };
  expect(await hashMetadata({ description: 'Adds an item', inputSchema })).toEqual({
    titleSha256: null,
    descriptionSha256: 'faf2c54074078cd38ad3411dfdf0ae4a5bed7adb9e08865697020ebaf8702293',
    inputSchemaSha256: 'c4dbc903d084eb1ff7887bf00776de03c862df902097a2f1835153ba26c81a52',
    outputSchemaSha256: null,
    annotationsSha256: null,
  });
});

it('ignores key order but not array order', () => {
  expect(canonicalJson({ b: 1, a: [1, 2] })).toBe(canonicalJson({ a: [1, 2], b: 1 }));
  expect(canonicalJson([1, 2])).not.toBe(canonicalJson([2, 1]));
});

it('keeps an own __proto__ key visible', () => {
  expect(canonicalJson(JSON.parse('{"__proto__":{"x":1}}'))).toBe('{"__proto__":{"x":1}}');
});

it('hashes a tool without metadata as all null', async () => {
  expect(new Set(Object.values(await hashMetadata(undefined)))).toEqual(new Set([null]));
});

it.each([
  ['https://a.example/app-*.js', 'https://a.example/app-3f2.js', true],
  ['https://a.example/app-*.js', 'https://a.example/app-/evil.js', false],
  ['https://a.example/app.js', 'https://a.example/appxjs', false],
  ['https://a.example/app.js', 'https://a.example/app.js.evil', false],
  ['https://a.example/app.js', 'https://evil.example/https://a.example/app.js', false],
])('matches %s against %s: %s', (pattern, url, expected) => {
  expect(matchesScript(pattern, url)).toBe(expected);
});
