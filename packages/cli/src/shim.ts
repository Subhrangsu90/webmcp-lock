import { installLock, type Lockfile } from '@webmcp-lock/core';

/** The `build` command replaces this name with the lockfile. */
declare const __WEBMCP_LOCK__: Lockfile;

installLock(__WEBMCP_LOCK__);
