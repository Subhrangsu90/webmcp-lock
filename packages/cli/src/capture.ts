import { canonicalJson, chain, interceptRegistrations } from '@webmcp-lock/core';
import type { Registration } from './registration';

/** `snapshot` replaces this name with a secret, new for every page visit. */
declare const __WEBMCP_LOCK_SECRET__: string;

// This runs before any script on the page, which may later replace everything used here. The
// console delivers text unchanged, while a Playwright binding would go through JSON.stringify.
const secret = __WEBMCP_LOCK_SECRET__;
const send = console.debug.bind(console);
const { origin } = self;

interceptRegistrations(({ tool, options, script, register }) =>
  chain(register(), () => {
    const registration: Registration = {
      name: tool.name!,
      ...(tool.metadata && { metadata: tool.metadata }),
      exposedTo: options.exposedTo ?? [],
      script,
      origin,
      page: location.origin + location.pathname,
    };
    // Not JSON.stringify, which would call a planted toJSON.
    send(secret + canonicalJson(registration));
  }),
);
