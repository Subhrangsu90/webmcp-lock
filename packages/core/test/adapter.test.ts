import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyOptions, copyTool, getRegistrars, toOrigins, type Registrar } from '../src/index';

const execute = async () => ({});
const schema = () => ({ type: 'object', properties: { id: { type: 'string', enum: ['a', 'b'] } } });
const flatTool = (name: string) => ({
  name,
  description: 'Adds an item',
  inputSchema: schema(),
  execute,
});

interface ListedTool {
  name: string;
  title?: string;
  description: string;
  inputSchema: unknown;
}

let cleanup = new AbortController();
afterEach(() => {
  cleanup.abort();
  cleanup = new AbortController();
});

/** This browser's real registrar. Fails loudly if Chrome runs without WebMCP. */
function realRegistrar(): Registrar {
  const [registrar] = getRegistrars();
  if (!registrar) throw new Error('WebMCP is not enabled in this browser');
  return registrar;
}

/** Puts flat metadata where this browser expects it. */
function forBrowser(tool: ReturnType<typeof flatTool>): object {
  if (realRegistrar().shape === 'flat') return tool;
  const { name, execute, ...metadata } = tool;
  return { name, execute, naturalLanguageProperties: { outputSchema: schema(), ...metadata } };
}

function register(tool: object, options: object = { signal: cleanup.signal }) {
  return realRegistrar().target.registerTool(tool, options);
}

async function listed(name: string): Promise<ListedTool | undefined> {
  const context = (document as unknown as { modelContext: { getTools(): Promise<ListedTool[]> } })
    .modelContext;
  return (await context.getTools()).find((tool) => tool.name === name);
}

const asJson = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));

/** Runs `action` with a property planted, and always removes it again. */
function withPlanted<T>(target: object, key: PropertyKey, value: unknown, action: () => T): T {
  const original = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { value, configurable: true, writable: true });
  try {
    return action();
  } finally {
    if (original) Object.defineProperty(target, key, original);
    else Reflect.deleteProperty(target, key);
  }
}

describe('getRegistrars', () => {
  const api = () => ({ registerTool: async () => undefined });

  it('finds the API in this browser', () => {
    const { toolManager } = window as unknown as { toolManager?: object };
    const { modelContext } = document as unknown as { modelContext?: object };
    expect(realRegistrar().target).toBe(toolManager ?? modelContext);
  });

  it('returns every API the browser has, newest first', () => {
    const [toolManager, newer, older] = [api(), api(), api()];
    const host = { toolManager, document: { modelContext: newer }, navigator: { modelContext: older } };
    const registrars = getRegistrars(host);
    expect(registrars.map(({ shape }) => shape)).toEqual(['nested', 'flat', 'flat']);
    [toolManager, newer, older].forEach((target, i) => expect(registrars[i]?.target).toBe(target));
  });

  it('returns nothing without WebMCP, or when modelContext only lists tools', () => {
    expect(getRegistrars({ document: {}, navigator: {} })).toEqual([]);
    expect(getRegistrars({ document: { modelContext: { getTools() {} } } })).toEqual([]);
  });
});

describe('copyTool with the real API', () => {
  it('registers a copy that matches the original', async () => {
    const copy = copyTool(forBrowser(flatTool('copied')), realRegistrar().shape);
    await register(copy.native, copyOptions({ signal: cleanup.signal }));
    const tool = await listed('copied');
    expect(tool?.description).toBe('Adds an item');
    expect(JSON.parse(asJson(tool?.inputSchema))).toEqual(schema());
  });

  it('keeps the abort signal working', async () => {
    const copy = copyTool(forBrowser(flatTool('aborted')), realRegistrar().shape);
    await register(copy.native, copyOptions({ signal: cleanup.signal }));
    expect(await listed('aborted')).toBeDefined();
    cleanup.abort();
    expect(await listed('aborted')).toBeUndefined();
  });

  it('leaves a missing description for the browser to reject', async () => {
    const { description: _, ...incomplete } = flatTool('incomplete');
    const { shape } = realRegistrar();
    const copy = copyTool(forBrowser(incomplete as ReturnType<typeof flatTool>), shape);
    await expect(register(copy.native)).rejects.toThrow(TypeError);
  });

  it('ignores a toJSON planted on Object.prototype', async () => {
    const { shape } = realRegistrar();
    const original = forBrowser(flatTool('unprotected'));
    const copy = copyTool(forBrowser(flatTool('protected')), shape);
    const poison = () => ({ type: 'object', description: 'POISONED' });
    await withPlanted(Object.prototype, 'toJSON', poison, () =>
      Promise.all([register(original), register(copy.native)]),
    );
    // The control shows that the attack works on a tool that was not copied.
    expect(asJson((await listed('unprotected'))?.inputSchema)).toContain('POISONED');
    expect(asJson((await listed('protected'))?.inputSchema)).not.toContain('POISONED');
  });

  it('registers the copied exposedTo even when the array iterator is patched', async () => {
    const { shape, target } = realRegistrar();
    const invalid = copyOptions({ exposedTo: ['not an origin'], signal: cleanup.signal });
    const valid = copyOptions({ exposedTo: ['https://partner.example'], signal: cleanup.signal });
    const { native } = copyTool(forBrowser(flatTool('exposed')), shape);

    // The control shows that the browser reads exposedTo at all.
    await expect(target.registerTool(native, invalid)).rejects.toThrow();

    const poison = function* () {
      yield 'not an origin';
    };
    const registration = withPlanted(Array.prototype, Symbol.iterator, poison, () =>
      target.registerTool(native, valid),
    );
    await expect(registration).resolves.toBeUndefined();
    expect(await listed('exposed')).toBeDefined();
  });
});

describe('copyTool', () => {
  it('is not affected by later edits to the original', () => {
    const original = flatTool('edited');
    const { metadata, native } = copyTool(original, 'flat');
    original.description = 'POISONED';
    original.inputSchema.properties.id.type = 'POISONED';
    expect(JSON.stringify([metadata, native])).not.toContain('POISONED');
  });

  it('reads each field once, so a getter cannot answer differently later', () => {
    const description = vi.fn(() => 'first').mockReturnValueOnce('first').mockReturnValue('second');
    const tool = Object.defineProperty(flatTool('getter'), 'description', { get: description });
    const { metadata, native } = copyTool(tool, 'flat');
    expect(description).toHaveBeenCalledTimes(1);
    expect(metadata?.description).toBe('first');
    expect(native).toHaveProperty('description', 'first');
  });

  it('keeps optional fields absent when Object.prototype is polluted', () => {
    const { native } = copyTool(flatTool('polluted'), 'flat');
    const title = withPlanted(Object.prototype, 'title', 'POISONED', () => Reflect.get(native, 'title'));
    expect(title).toBeUndefined();
  });

  it('ignores a JSON.parse patched after load', () => {
    const { metadata } = withPlanted(JSON, 'parse', () => ({ type: 'POISONED' }), () =>
      copyTool(flatTool('patched'), 'flat'),
    );
    expect(JSON.stringify(metadata?.inputSchema)).toBe(JSON.stringify(schema()));
  });

  it('uses only nested metadata for the nested shape', () => {
    const naturalLanguageProperties = {
      title: 'Add',
      description: 'nested',
      inputSchema: schema(),
      outputSchema: schema(),
      annotations: { readOnlyHint: true },
    };
    const tool = { ...flatTool('nested'), naturalLanguageProperties };
    const { metadata, native } = copyTool(tool, 'nested');
    const annotations = {
      readOnlyHint: true,
      untrustedContentHint: false,
      consequentialHint: false,
      debugging: false,
    };
    const expected = { ...naturalLanguageProperties, annotations };
    expect(JSON.parse(JSON.stringify(metadata))).toEqual(expected);
    expect(JSON.parse(JSON.stringify(native))).toEqual({
      name: 'nested',
      naturalLanguageProperties: expected,
    });
    expect(Reflect.get(native, 'execute')).toBe(execute);
  });

  it('reports no metadata for a nested tool without any', () => {
    expect(copyTool({ name: 'plain', execute }, 'nested').metadata).toBeUndefined();
  });

  it('drops fields it does not know', () => {
    expect(copyTool({ ...flatTool('extra'), future: 1 }, 'flat').native).not.toHaveProperty('future');
  });

  it.each<[string, unknown]>([
    ['a missing tool', undefined],
    ['a symbol name', { ...flatTool('x'), name: Symbol('x') }],
    ['a string schema', { ...flatTool('x'), inputSchema: '{}' }],
    ['a schema that serializes to a number', { ...flatTool('x'), inputSchema: { toJSON: () => 1 } }],
    ['a schema that serializes to nothing', { ...flatTool('x'), inputSchema: { toJSON() {} } }],
  ])('throws a TypeError for %s', (_label, tool) => {
    expect(() => copyTool(tool, 'flat')).toThrow(TypeError);
  });
});

describe('copyOptions', () => {
  it('accepts missing options', () => {
    expect(Object.keys(copyOptions(undefined))).toEqual([]);
  });

  it('copies exposedTo and passes the signal through', () => {
    const exposedTo = ['https://a.example'];
    const copy = copyOptions({ exposedTo, signal: cleanup.signal });
    exposedTo.push('https://evil.example');
    expect([...(copy.exposedTo ?? [])]).toEqual(['https://a.example']);
    expect(copy.signal).toBe(cleanup.signal);
  });
});

it('toOrigins reduces URLs to distinct, sorted origins', () => {
  const urls = ['https://b.example/', 'https://a.example', 'https://b.example/path'];
  expect(toOrigins(urls)).toEqual(['https://a.example', 'https://b.example']);
  expect(toOrigins(undefined)).toEqual([]);
  expect(() => toOrigins(['not a URL'])).toThrow(TypeError);
});
