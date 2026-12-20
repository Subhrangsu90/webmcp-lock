import { callerScript, copyOptions, copyTool, getRegistrar, type RegisterTool } from '@webmcp-lock/core';
import { BINDING, type Registration } from './registration';

const send = (globalThis as unknown as Record<string, (json: string) => unknown>)[BINDING];
const registrar = getRegistrar();

if (registrar && send) {
  const { shape } = registrar;
  const prototype = Object.getPrototypeOf(registrar.target) as { registerTool: RegisterTool };
  const native = prototype.registerTool;

  prototype.registerTool = async function registerTool(this: unknown, tool, options) {
    const script = callerScript(registerTool);
    const copy = copyTool(tool, shape);
    const copiedOptions = copyOptions(options);
    await Reflect.apply(native, this, [copy.native, copiedOptions]);
    const registration: Registration = {
      name: copy.name!,
      ...(copy.metadata && { metadata: copy.metadata }),
      exposedTo: copiedOptions.exposedTo ?? [],
      script,
      origin: self.origin,
      page: location.origin + location.pathname,
    };
    send(JSON.stringify(registration));
    return undefined;
  };
}
