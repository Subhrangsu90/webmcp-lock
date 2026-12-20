import { getLister, readListed, toOrigins } from './adapter';
import { hashMetadata, type MetadataHashes } from './hash';
import { interceptRegistrations, type RegistrationCall } from './intercept';
import type { Lockfile, Mode } from './lockfile';
import { scriptMatcher } from './match';
import {
  addEventListener,
  assign,
  chain,
  create,
  deleteProperty,
  NativeDate,
  NativeDOMException,
  rejected,
  resolved,
  slice,
  startsWith,
  toISOString,
} from './primordials';

export type Reason =
  | 'unknown-tool'
  | 'title-changed'
  | 'description-changed'
  | 'schema-changed'
  | 'annotations-changed'
  | 'exposure-changed'
  | 'script-not-allowed'
  | 'redefined-mid-session'
  | 'unguarded-tool';

export interface Violation {
  type: 'webmcp-lock-violation';
  tool: string;
  reason: Reason;
  /** Null when the script is unknown, as it always is for tools that bypassed the shim. */
  script: string | null;
  page: string;
  mode: Mode;
  time: string;
}

interface Entry {
  hashes: MetadataHashes;
  exposedTo: string;
  scripts: ((url: string) => boolean)[] | undefined;
}

type Dictionary<T> = Record<string, T | undefined>;

const HASHES: [keyof MetadataHashes, Reason][] = [
  ['titleSha256', 'title-changed'],
  ['descriptionSha256', 'description-changed'],
  ['inputSchemaSha256', 'schema-changed'],
  ['outputSchemaSha256', 'schema-changed'],
  ['annotationsSha256', 'annotations-changed'],
];

/** Without a prototype, so nothing planted on Object.prototype looks like an entry. */
function dictionary<T>(): Dictionary<T> {
  return create(null);
}

/**
 * Enforces a lockfile on this window. Must run before any other script, because a script that
 * runs earlier can keep the browser's own `registerTool`. Does nothing without WebMCP.
 */
export function installLock(lock: Lockfile, onViolation: (violation: Violation) => void): void {
  const { mode } = lock;
  const entries = dictionary<Entry>();
  for (const tool of lock.tools) {
    entries[tool.name] = {
      hashes: { ...tool },
      exposedTo: toOrigins(tool.exposedTo).join(),
      scripts: tool.allowedScripts?.map(scriptMatcher),
    };
  }
  /** Tools the shim let through and that are still registered. */
  const live = dictionary<object>();
  /** Every name the shim ever let through. */
  const known = dictionary<true>();
  const reported = dictionary<true>();

  function report(tool: string, reason: Reason, script: string | null): void {
    const key = `${reason} ${tool} ${script}`;
    if (reported[key]) return;
    reported[key] = true;
    const time = toISOString(new NativeDate());
    const page = location.pathname;
    onViolation({ type: 'webmcp-lock-violation', tool, reason, script, page, mode, time });
  }

  function metadataProblem(entry: Entry, hashes: MetadataHashes): Reason | undefined {
    for (let i = 0; i < HASHES.length; i++) {
      const key = HASHES[i]![0];
      if (entry.hashes[key] !== hashes[key]) return HASHES[i]![1];
    }
    return undefined;
  }

  function problem(name: string, { tool, options, script }: RegistrationCall): Reason | undefined {
    const entry = entries[name];
    if (!entry) return 'unknown-tool';
    const changed = metadataProblem(entry, hashMetadata(tool.metadata));
    if (changed) return changed;
    const origins = toOrigins(options.exposedTo);
    let exposedTo = '';
    for (let i = 0; i < origins.length; i++) exposedTo += (i ? ',' : '') + origins[i];
    if (entry.exposedTo !== exposedTo) return 'exposure-changed';
    return scriptAllowed(entry, script) ? undefined : 'script-not-allowed';
  }

  function scriptAllowed({ scripts }: Entry, script: string | null): boolean {
    const { origin } = location;
    const sameOrigin = script !== null && startsWith(script, `${origin}/`);
    if (!scripts) return script === null || sameOrigin;
    if (script === null) return false;
    // Lets a lock made for production also work on a staging or local copy of the site.
    const url = sameOrigin ? lock.origin + slice(script, origin.length) : script;
    for (let i = 0; i < scripts.length; i++) if (scripts[i]!(url)) return true;
    return false;
  }

  /** Registers the tool and remembers it for as long as it stays registered. */
  function admit(name: string, call: RegistrationCall): Promise<undefined> {
    const registration = call.register();
    // A name already in use makes the browser refuse this call, so the first one stays.
    if (live[name]) return registration;
    const token = {};
    const forget = () => {
      if (live[name] === token) deleteProperty(live, name);
    };
    live[name] = token;
    known[name] = true;
    const { signal } = call.options;
    if (signal) {
      try {
        addEventListener(signal, 'abort', forget, { once: true });
      } catch {
        // Not a signal, so the browser refuses the call too.
      }
    }
    return chain(registration, undefined, (error) => {
      forget();
      throw error;
    });
  }

  const installed = interceptRegistrations((call) => {
    const { name } = call.tool;
    // Without a name the browser refuses the tool by itself.
    if (name === undefined) return call.register();
    const reason = problem(name, call);
    if (reason) {
      report(name, reason, call.script);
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
    const before = assign(dictionary<object>(), live);
    chain(lister.getTools(), (tools) => {
      for (let i = 0; i < tools.length; i++) {
        const { name, metadata, own } = readListed(tools[i]!);
        if (own) {
          if (before[name] || live[name]) continue;
          report(name, known[name] ? 'redefined-mid-session' : 'unguarded-tool', null);
        } else {
          // A same-origin frame has its own shim or none. Either way its tools must be in the lock.
          const entry = entries[name];
          if (entry && !metadataProblem(entry, hashMetadata(metadata))) continue;
          report(name, 'unguarded-tool', null);
        }
      }
    });
  }
  addEventListener(lister.target, 'toolchange', audit);
  audit();
}
