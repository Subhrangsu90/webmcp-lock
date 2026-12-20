/**
 * Built-ins captured at load, before any other script on the page can replace them.
 *
 * Code that runs after installation must use these instead of globals and prototype methods, and
 * must avoid syntax that looks methods up: `for...of`, array spread and destructuring, `await`.
 * Adding items to an ordinary array is unsafe too, because it calls setters planted on
 * Array.prototype; use {@link list}.
 */

/** Makes a method callable as a function that takes `this` first. */
function uncurry<Args extends unknown[], Result>(
  method: (...args: Args) => Result,
): (self: unknown, ...args: Args) => Result {
  return method.call.bind(method) as (self: unknown, ...args: Args) => Result;
}

export const { apply, deleteProperty } = Reflect;
export const {
  assign,
  create,
  defineProperty,
  getOwnPropertyDescriptor,
  getPrototypeOf,
  hasOwn,
  keys,
  setPrototypeOf,
  values,
} = Object;
export const { parse, stringify } = JSON;
export const { isArray } = Array;

export const NativeDate = Date;
export const NativeDOMException = globalThis.DOMException;
export const NativeError = Error;
export const NativeURL = URL;
export const Words = Uint32Array;

export const sort = uncurry(Array.prototype.sort);
export const toWellFormed = uncurry(String.prototype.toWellFormed);
export const startsWith = uncurry(String.prototype.startsWith);
export const slice = uncurry(String.prototype.slice);
export const numberToString = uncurry(Number.prototype.toString);
export const toISOString = uncurry(Date.prototype.toISOString);
export const exec = uncurry(RegExp.prototype.exec);
export const addEventListener = uncurry(EventTarget.prototype.addEventListener);

const getter = (prototype: object, key: string) =>
  uncurry(getOwnPropertyDescriptor(prototype, key)!.get!);
export const urlOrigin = getter(URL.prototype, 'origin') as (url: URL) => string;
export const isAborted = getter(AbortSignal.prototype, 'aborted') as (signal: unknown) => boolean;
export const byteLength = getter(getPrototypeOf(Uint8Array.prototype), 'length') as (
  bytes: Uint8Array,
) => number;

export const warn = console.warn.bind(console);
export const sendRequest = fetch.bind(globalThis) as (
  url: string,
  init: RequestInit,
) => Promise<unknown>;

const encoder = new TextEncoder();
export const encode = encoder.encode.bind(encoder);

export const resolved = Promise.resolve.bind(Promise) as () => Promise<undefined>;
export const rejected = Promise.reject.bind(Promise) as (reason: unknown) => Promise<never>;

const then = uncurry(Promise.prototype.then);
const ownConstructor = assign(create(null), { value: undefined, configurable: true });
/**
 * Promise.prototype.then, except that it does not look up `promise.constructor`, which a page can
 * replace with a getter. An export called `then` would make the module itself look like a promise.
 */
export function chain<T>(
  promise: Promise<T>,
  onFulfilled?: (value: T) => void,
  onRejected?: (reason: unknown) => undefined,
): Promise<undefined> {
  defineProperty(promise, 'constructor', ownConstructor);
  return then(promise, onFulfilled as never, onRejected) as Promise<undefined>;
}

const arrayPrototype = Array.prototype;
/** An empty array without a prototype. Pass it through {@link toArray} before giving it away. */
export const list = <T>(): T[] => setPrototypeOf([], null);
export const toArray = <T>(items: T[]): T[] => setPrototypeOf(items, arrayPrototype);
