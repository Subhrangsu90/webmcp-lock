import { interceptRegistrations } from '@webmcp-lock/core';
import { BINDING, type Registration } from './registration';

const send = (globalThis as unknown as Record<string, (json: string) => unknown>)[BINDING];

if (send) {
  interceptRegistrations(async ({ tool, options, script, register }) => {
    await register();
    const registration: Registration = {
      name: tool.name!,
      ...(tool.metadata && { metadata: tool.metadata }),
      exposedTo: options.exposedTo ?? [],
      script,
      origin: self.origin,
      page: location.origin + location.pathname,
    };
    send(JSON.stringify(registration));
    return undefined;
  });
}
