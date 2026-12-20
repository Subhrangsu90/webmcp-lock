import { installLock, type Lockfile } from '@webmcp-lock/core';

/** The `build` command replaces this name with the lockfile. */
declare const __WEBMCP_LOCK__: Lockfile;

// Captured at load, so page scripts cannot silence the reports.
const { warn } = console;

installLock(__WEBMCP_LOCK__, (violation) => {
  warn(`[webmcp-lock] ${violation.reason}: "${violation.tool}"`, violation);
});
