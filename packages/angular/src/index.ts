import { type EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { installLock, type Lockfile } from '@webmcp-lock/core';

export interface WebMcpLockOptions {
  /** The contents of `webmcp.lock.json`, imported as JSON. */
  lock: {
    version: number;
    origin: string;
    mode: string;
    reportUri?: string;
    tools: {
      name: string;
      titleSha256: string | null;
      descriptionSha256: string | null;
      inputSchemaSha256: string | null;
      outputSchemaSha256: string | null;
      annotationsSha256: string | null;
      exposedTo: string[];
      allowedScripts?: string[];
    }[];
  };
  /** Replaces the mode in the lockfile. */
  mode?: 'enforce' | 'quarantine' | 'report-only';
  /** Replaces the report address in the lockfile. */
  reportUri?: string;
}

/**
 * Enforces a WebMCP lockfile from the moment the application config is created, so it can be
 * listed before or after the providers that register tools.
 *
 * It covers this app's tools and scripts that load after the app. Scripts that run earlier need
 * the script made by `webmcp-lock build`. With both, the script does the work and this is idle.
 */
export function provideWebMcpLock({ lock, mode, reportUri }: WebMcpLockOptions): EnvironmentProviders {
  const merged = { ...lock, ...(mode && { mode }), ...(reportUri !== undefined && { reportUri }) };
  if (merged.version !== 1 || !['enforce', 'quarantine', 'report-only'].includes(merged.mode)) {
    throw new Error('provideWebMcpLock needs a version 1 lockfile made by "webmcp-lock snapshot"');
  }
  // There is nothing to guard while rendering on a server.
  if (typeof document !== 'undefined') installLock(merged as Lockfile);
  return makeEnvironmentProviders([]);
}
