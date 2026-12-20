/**
 * The only module that knows which version of the WebMCP API the browser has.
 *
 * - nested: `window.toolManager.registerTool()`, metadata under `naturalLanguageProperties`
 * - flat: `document.modelContext` or the older `navigator.modelContext`, metadata on the tool
 */

// Captured at load, so page scripts that patch these later cannot tamper with a copy.
const { parse, stringify } = JSON;
const { apply } = Reflect;
const { create, defineProperty, setPrototypeOf, values } = Object;
const { toWellFormed } = String.prototype;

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

/** Finds the object that registers tools, or null when the browser has no WebMCP. */
export function getRegistrar(host: object = globalThis): Registrar | null {
  const { toolManager, document, navigator } = host as Record<string, Bag | undefined>;
  const candidates: [unknown, MetadataShape][] = [
    [toolManager, 'nested'],
    [document?.modelContext, 'flat'],
    [navigator?.modelContext, 'flat'],
  ];
  for (const [target, shape] of candidates) {
    // With toolManager, modelContext still exists but only lists tools.
    if (isObject(target) && typeof target.registerTool === 'function') {
      return { target: target as unknown as Registrar['target'], shape };
    }
  }
  return null;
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
    for (const key of METADATA_KEYS) {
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

const METADATA_KEYS = ['title', 'description', 'inputSchema', 'outputSchema', 'annotations'] as const;

function copyMetadata(source: Bag): ToolMetadata {
  const copy: ToolMetadata = bare();
  const title = copyString(source.title);
  const description = copyString(source.description);
  const inputSchema = copySchema(source.inputSchema, 'inputSchema');
  const outputSchema = copySchema(source.outputSchema, 'outputSchema');
  const annotations = source.annotations;
  if (title !== undefined) copy.title = apply(toWellFormed, title, []);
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
    const value = apply(toWellFormed, `${item as string}`, []);
    defineProperty(copy, copy.length, { value, enumerable: true });
  }
  return copy;
}
