const { apply } = Reflect;
const { exec } = RegExp.prototype;

/** Whether a script URL fits an `allowedScripts` pattern. `*` matches anything except `/`. */
export function matchesScript(pattern: string, url: string): boolean {
  const source = pattern
    .split('*')
    .map((part) => part.replace(/[\\^$.+?()[\]{}|]/g, '\\$&'))
    .join('[^/]*');
  return apply(exec, new RegExp(`^${source}$`), [url]) !== null;
}
