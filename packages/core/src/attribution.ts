/**
 * Finds which script called `registerTool`.
 *
 * The text of `error.stack` cannot be trusted: any script can rename itself there with a
 * `//# sourceURL=` comment. V8's structured call sites still give the URL it was loaded from.
 */

interface CallSite {
  getFileName(): string | null | undefined;
  isEval(): boolean;
  getEvalOrigin(): string | undefined;
  isNative(): boolean;
}

interface V8ErrorConstructor extends ErrorConstructor {
  captureStackTrace(target: object, below?: Function): void;
}

// Captured at load, so page scripts that patch these later cannot fake the answer.
const NativeError = Error as V8ErrorConstructor;
const { captureStackTrace } = NativeError;
const { apply, deleteProperty } = Reflect;
const { defineProperty, getOwnPropertyDescriptor, getPrototypeOf } = Object;
const { exec } = RegExp.prototype;
const callSite = getPrototypeOf(callSites()?.[0] ?? {}) as Partial<CallSite>;
const { getFileName, isEval } = callSite;

const HTTP_URL = /^https?:\/\/[^?#]+/;

/**
 * The URL of the script that called `below`, without query or fragment. An inline script has the
 * URL of its page. Null when there is no trustworthy answer: eval'd code, blob or data URLs, a
 * call straight from the event loop, or a page that interferes with stack capture.
 */
export function callerScript(below: Function): string | null {
  const sites = callSites(below);
  if (!sites || !getFileName || !isEval) return null;
  for (let i = 0; i < sites.length; i++) {
    const site = sites[i];
    // Code made by eval has no URL of its own, and whoever runs it may not be who wrote it.
    if (apply(isEval, site, [])) return null;
    const file = apply(getFileName, site, []);
    // Built-ins such as Array.prototype.forEach have no file; the script using them comes next.
    if (file) return (apply(exec, HTTP_URL, [file]) as RegExpExecArray | null)?.[0] ?? null;
  }
  return null;
}

function callSites(below?: Function): CallSite[] | undefined {
  if (!captureStackTrace) return undefined;
  let sites: CallSite[] | undefined;
  const hook = getOwnPropertyDescriptor(NativeError, 'prepareStackTrace');
  const limit = getOwnPropertyDescriptor(NativeError, 'stackTraceLimit');
  try {
    const temporary = { configurable: true, writable: true };
    defineProperty(NativeError, 'stackTraceLimit', { ...temporary, value: 20 });
    defineProperty(NativeError, 'prepareStackTrace', {
      ...temporary,
      value: (_error: unknown, captured: CallSite[]) => {
        sites = captured;
      },
    });
    const holder: { stack?: unknown } = {};
    captureStackTrace(holder, below);
    void holder.stack;
  } catch {
    // The page locked these properties, so whatever was captured cannot be trusted.
    sites = undefined;
  } finally {
    restore('prepareStackTrace', hook);
    restore('stackTraceLimit', limit);
  }
  return sites;
}

function restore(name: string, descriptor: PropertyDescriptor | undefined): void {
  try {
    if (descriptor) defineProperty(NativeError, name, descriptor);
    else deleteProperty(NativeError, name);
  } catch {
    // Only possible when the page locked the property, in which case it was never changed.
  }
}
