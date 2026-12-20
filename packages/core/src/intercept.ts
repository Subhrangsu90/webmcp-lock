import {
  copyOptions,
  copyTool,
  getRegistrars,
  type OptionsCopy,
  type RegisterTool,
  type ToolCopy,
} from './adapter';
import { callerScript } from './attribution';
import {
  apply,
  defineProperty,
  getOwnPropertyDescriptor,
  getPrototypeOf,
  hasOwn,
  rejected,
} from './primordials';

/** Marks a replaced method, also for another copy of this code in the same window. */
const GUARDED = Symbol.for('webmcp-lock');

/** One `registerTool` call. The copies are what will be registered, whatever the caller does next. */
export interface RegistrationCall {
  tool: ToolCopy;
  options: OptionsCopy;
  /** The calling script, or null when it could not be identified. */
  script: string | null;
  /** Passes the copies on to the browser. */
  register(): Promise<undefined>;
}

/**
 * Routes every `registerTool` call in this window through `handle`. The method is replaced where
 * it is defined, normally on a prototype, so it cannot be reached around the replacement.
 *
 * Returns false when there is nothing to do: the browser has no WebMCP, or this window is already
 * guarded. A second layer would hide the real caller from the first.
 */
export function interceptRegistrations(
  handle: (call: RegistrationCall) => Promise<undefined>,
): boolean {
  const registrars = getRegistrars();
  for (const { target } of registrars) {
    for (let holder = target as object | null; holder; holder = getPrototypeOf(holder)) {
      if (getOwnPropertyDescriptor(holder, 'registerTool')?.value?.[GUARDED]) return false;
    }
  }
  const done = new Set<object>();
  for (const { target, shape } of registrars) {
    let holder: object = target;
    while (!hasOwn(holder, 'registerTool')) holder = getPrototypeOf(holder);
    if (done.has(holder)) continue;
    done.add(holder);

    const descriptor = getOwnPropertyDescriptor(holder, 'registerTool')!;
    const native = target.registerTool;
    const registerTool: RegisterTool = function (this: unknown, tool, options) {
      // Like the original, report every problem through the promise.
      try {
        const script = callerScript(registerTool);
        const copy = copyTool(tool, shape);
        const copiedOptions = copyOptions(options);
        const register = () => apply(native, this, [copy.native, copiedOptions]);
        return handle({ tool: copy, options: copiedOptions, script, register });
      } catch (error) {
        return rejected(error);
      }
    };
    defineProperty(registerTool, GUARDED, { value: true });
    // Stays writable, because pages and polyfills may wrap it. They can only wrap this version.
    defineProperty(holder, 'registerTool', { ...descriptor, value: registerTool });
  }
  return done.size > 0;
}
