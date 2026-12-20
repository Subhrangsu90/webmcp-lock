/**
 * The only module that knows which version of the WebMCP API the browser has.
 *
 * - nested: `window.toolManager.registerTool()`, metadata under `naturalLanguageProperties`
 * - flat: `document.modelContext` or the older `navigator.modelContext`, metadata on the tool
 */

import {
  apply,
  create,
  defineProperty,
  getOwnPropertyDescriptor,
  list,
  NativeURL,
  parse,
  setPrototypeOf,
  sort,
  stringify,
  toArray,
  toWellFormed,
  urlOrigin,
  values,
} from './primordials';

export type MetadataShape = 'flat' | 'nested';

export type RegisterTool = (tool: object, options?: object) => Promise<undefined>;

export interface Registrar {
  target: { registerTool: RegisterTool };
  shape: MetadataShape;
}

export interface ToolAnnotations {
  readOnlyHint: boolean;
  untrustedContentHint: boolean;
  consequentialHint: boolean;
  debugging: boolean;
}

/** Tool metadata in one form, whichever API version it came from. */
export interface ToolMetadata {
  title?: string;
  description?: string;
  inputSchema?: object;
  outputSchema?: object;
  annotations?: ToolAnnotations;
}

const METADATA_KEYS = ['title', 'description', 'inputSchema', 'outputSchema', 'annotations'] as const;

export interface ToolCopy {
  name: string | undefined;
  /** Undefined when a nested-shape tool has no `naturalLanguageProperties`. */
  metadata: ToolMetadata | undefined;
  /** The same values in the shape this browser's `registerTool` expects. */
  native: object;
}

export interface OptionsCopy {
  exposedTo?: string[];
  signal?: unknown;
}

type Bag = Record<PropertyKey, unknown>;

function isObject(value: unknown): value is Bag {
  return (typeof value === 'object' && value !== null) || typeof value === 'function';
}

/**
 * Finds every object that can register tools, newest API first. Empty without WebMCP.
 * A browser may offer two during a transition, and leaving one unguarded would be a way around.
 */
export function getRegistrars(host: object = globalThis): Registrar[] {
  const { toolManager, document, navigator } = host as Record<string, Bag | undefined>;
  const candidates: [unknown, MetadataShape][] = [
    [toolManager, 'nested'],
    [document?.modelContext, 'flat'],
    [navigator?.modelContext, 'flat'],
  ];
  const registrars: Registrar[] = [];
  for (const [target, shape] of candidates) {
    // With toolManager, modelContext still exists but only lists tools.
    if (isObject(target) && typeof target.registerTool === 'function') {
      registrars.push({ target: target as unknown as Registrar['target'], shape });
    }
  }
  return registrars;
}

export interface Lister {
  /** Fires `toolchange`. */
  target: object;
  getTools(): Promise<object[]>;
}

/** Finds the object that lists registered tools, or null when the browser has none. */
export function getLister(): Lister | null {
  const { document, navigator } = globalThis as unknown as Record<string, Bag | undefined>;
  const target = document?.modelContext ?? navigator?.modelContext;
  if (!isObject(target) || typeof target.getTools !== 'function') return null;
  const { getTools } = target;
  return { target, getTools: () => apply(getTools, target, []) };
}

const toolPrototype = (globalThis as { Tool?: { prototype: object } }).Tool?.prototype;
const getters = bare<Record<string, (() => unknown) | undefined>>();
for (const key of ['name', 'title', 'description', 'inputSchema', 'outputSchema', 'annotations', 'source', 'window']) {
  getters[key] = toolPrototype && getOwnPropertyDescriptor(toolPrototype, key)?.get;
}

/** Reads a tool returned by {@link Lister.getTools}. */
export function readListed(tool: object): { name: string; metadata: ToolMetadata; own: boolean } {
  const read = (key: string): unknown => {
    if (!toolPrototype) return (tool as Bag)[key];
    return getters[key] && apply(getters[key], tool, []);
  };
  const metadata: ToolMetadata = bare();
  // The browser lists a missing title as '' and other missing fields as null.
  for (let i = 0; i < METADATA_KEYS.length; i++) {
    const key = METADATA_KEYS[i]!;
    const value = read(key);
    if (value !== null && value !== undefined && !(key === 'title' && value === '')) {
      (metadata as Bag)[key] = value;
    }
  }
  // Chrome 159 calls the owner `window`; the current draft calls it `source`.
  const owner = read('source') ?? read('window') ?? window;
  return { name: read('name') as string, metadata, own: owner === window };
}

/** The distinct origins in an `exposedTo` list, sorted. Throws for anything that is not a URL. */
export function toOrigins(exposedTo: string[] | undefined): string[] {
  const all = list<string>();
  for (let i = 0; i < (exposedTo?.length ?? 0); i++) {
    all[i] = urlOrigin(new NativeURL(exposedTo![i]!));
  }
  sort(all);
  const distinct = list<string>();
  for (let i = 0; i < all.length; i++) {
    if (i === 0 || all[i] !== all[i - 1]) distinct[distinct.length] = all[i]!;
  }
  return toArray(distinct);
}

/**
 * Copies a tool so that what gets checked is exactly what gets registered.
 *
 * Each field is read once and converted the way the browser would convert it. Unknown fields are
 * dropped. A missing required field stays missing, so the browser rejects it as usual.
 * Throws a TypeError for values the browser would also refuse.
 */
export function copyTool(tool: unknown, shape: MetadataShape): ToolCopy {
  if (!isObject(tool)) throw new TypeError('The tool must be an object');
  const native = bare();
  const name = copyString(tool.name);
  if (name !== undefined) native.name = name;
  const { execute } = tool;
  if (execute !== undefined) native.execute = execute;

  if (shape === 'flat') {
    const metadata = copyMetadata(tool);
    for (let i = 0; i < METADATA_KEYS.length; i++) {
      const key = METADATA_KEYS[i]!;
      if (metadata[key] !== undefined) native[key] = metadata[key];
    }
    return { name, metadata, native };
  }

  const source = tool.naturalLanguageProperties;
  if (source === undefined) return { name, metadata: undefined, native };
  const metadata = copyMetadata(asDictionary(source, 'naturalLanguageProperties'));
  native.naturalLanguageProperties = metadata;
  return { name, metadata, native };
}

/** Copies registration options with the same guarantees as {@link copyTool}. */
export function copyOptions(options: unknown): OptionsCopy {
  const source = asDictionary(options ?? {}, 'options');
  const copy: OptionsCopy = bare();
  const { exposedTo, signal } = source;
  if (exposedTo !== undefined) copy.exposedTo = copyStrings(exposedTo);
  if (signal !== undefined) copy.signal = signal;
  return copy;
}

function copyMetadata(source: Bag): ToolMetadata {
  const copy: ToolMetadata = bare();
  const title = copyString(source.title);
  const description = copyString(source.description);
  const inputSchema = copySchema(source.inputSchema, 'inputSchema');
  const outputSchema = copySchema(source.outputSchema, 'outputSchema');
  const annotations = source.annotations;
  if (title !== undefined) copy.title = toWellFormed(title);
  if (description !== undefined) copy.description = description;
  if (inputSchema !== undefined) copy.inputSchema = inputSchema;
  if (outputSchema !== undefined) copy.outputSchema = outputSchema;
  if (annotations !== undefined) {
    const hints = asDictionary(annotations, 'annotations');
    const result: ToolAnnotations = bare();
    result.readOnlyHint = !!hints.readOnlyHint;
    result.untrustedContentHint = !!hints.untrustedContentHint;
    result.consequentialHint = !!hints.consequentialHint;
    result.debugging = !!hints.debugging;
    copy.annotations = result;
  }
  return copy;
}

/** An object without a prototype, so values planted on Object.prototype never show through. */
function bare<T extends object = Bag>(): T {
  return create(null) as T;
}

/** Web IDL treats null as an empty dictionary and refuses other primitives. */
function asDictionary(value: unknown, field: string): Bag {
  if (value === null) return bare();
  if (!isObject(value)) throw new TypeError(`${field} must be an object`);
  return value;
}

function copyString(value: unknown): string | undefined {
  // A template literal, unlike String(), throws for symbols as the browser does.
  return value === undefined ? undefined : `${value as string}`;
}

function copySchema(value: unknown, field: string): object | undefined {
  if (value === undefined) return undefined;
  const json = isObject(value) ? stringify(value) : undefined;
  const copy: unknown = json === undefined ? undefined : parse(json);
  if (!isObject(copy)) throw new TypeError(`${field} must serialize to a JSON object`);
  return stripPrototypes(copy);
}

/** Stops the browser from finding a planted `toJSON` when it serializes the copy. */
function stripPrototypes(value: Bag): object {
  setPrototypeOf(value, null);
  const children = values(value);
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (isObject(child)) stripPrototypes(child);
  }
  return value;
}

/** Defines each item instead of pushing it, so a patched Array.prototype cannot interfere. */
function copyStrings(source: unknown): string[] {
  const copy: string[] = [];
  for (const item of source as Iterable<unknown>) {
    const value = toWellFormed(`${item as string}`);
    defineProperty(copy, copy.length, { value, enumerable: true });
  }
  return copy;
}
