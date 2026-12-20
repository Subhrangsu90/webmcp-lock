import { getLister, readListed } from './adapter';
import { compileLock, dictionary, findDifference, findMetadataDifference } from './check';
import { interceptRegistrations, type RegistrationCall } from './intercept';
import type { Lockfile } from './lockfile';
import {
  addEventListener,
  chain,
  isAborted,
  keys,
  NativeDate,
  NativeDOMException,
  rejected,
  resolved,
  toISOString,
} from './primordials';
import { createReporter, type Reason } from './report';

/** A registration the shim let through. */
interface Admission {
  signal: unknown;
  refused: boolean;
}

/**
 * Enforces a lockfile on this window. Must run before any other script, because a script that
 * runs earlier can keep the browser's own `registerTool`. Does nothing without WebMCP, or when
 * this window is already guarded.
 */
export function installLock(lock: Lockfile): void {
  const { mode } = lock;
  const compiled = compileLock(lock);
  const send = createReporter(lock.reportUri);
  /** The latest admission for every name the shim ever let through. */
  const admitted = dictionary<Admission>();
  const reported = dictionary<true>();

  function report(tool: string, reason: Reason, script: string | null): void {
    const key = `${reason} ${tool} ${script}`;
    if (reported[key]) return;
    reported[key] = true;
    const time = toISOString(new NativeDate());
    const page = location.pathname;
    send({ type: 'webmcp-lock-violation', tool, reason, script, page, mode, time });
  }

  /**
   * Whether the tool the shim let through is still registered. Asks the signal, because another
   * script can stop its `abort` event.
   */
  function isLive(name: string): boolean {
    const admission = admitted[name];
    if (!admission || admission.refused) return false;
    try {
      return !admission.signal || !isAborted(admission.signal);
    } catch {
      // Not a signal, so the browser refuses the call.
      return false;
    }
  }

  /** Registers the tool and remembers that it came through the shim. */
  function admit(name: string, call: RegistrationCall): Promise<undefined> {
    const registration = call.register();
    // A name already in use makes the browser refuse this call, so the first one stays.
    if (isLive(name)) return registration;
    const admission: Admission = { signal: call.options.signal, refused: false };
    admitted[name] = admission;
    return chain(registration, undefined, (error) => {
      admission.refused = true;
      throw error;
    });
  }

  const installed = interceptRegistrations((call) => {
    const { tool, options, script } = call;
    const { name, metadata } = tool;
    // Without a name the browser refuses the tool by itself.
    if (name === undefined) return call.register();
    const use = { name, metadata, exposedTo: options.exposedTo, script };
    const reason = findDifference(compiled, use, location.origin);
    if (reason) {
      report(name, reason, script);
      if (mode === 'quarantine') return resolved();
      if (mode !== 'report-only') {
        return rejected(
          new NativeDOMException(`WebMCP-Lock blocked "${name}" (${reason})`, 'NotAllowedError'),
        );
      }
    }
    return admit(name, call);
  });
  const lister = installed && getLister();
  if (!lister) return;

  /** Reports listed tools that never came through the shim. They cannot be removed. */
  function audit(): void {
    if (!lister) return;
    // A tool may be removed while the list is on its way, so it counts if live at either end.
    const before = dictionary<boolean>();
    const names = keys(admitted);
    for (let i = 0; i < names.length; i++) before[names[i]!] = isLive(names[i]!);
    chain(lister.getTools(), (tools) => {
      for (let i = 0; i < tools.length; i++) {
        const { name, metadata, own } = readListed(tools[i]!);
        if (own) {
          if (before[name] || isLive(name)) continue;
          report(name, admitted[name] ? 'redefined-mid-session' : 'unguarded-tool', null);
        } else if (findMetadataDifference(compiled, name, metadata)) {
          // A same-origin frame has its own shim or none. Either way its tools must be in the lock.
          report(name, 'unguarded-tool', null);
        }
      }
    });
  }
  // As a capturing listener, because those run first and could stop the event for the others.
  addEventListener(lister.target, 'toolchange', audit, true);
  audit();
}
