import { exec } from './primordials';

/** Turns an `allowedScripts` pattern into a test. `*` matches anything except `/`. */
export function scriptMatcher(pattern: string): (url: string) => boolean {
  const source = pattern
    .split('*')
    .map((part) => part.replace(/[\\^$.+?()[\]{}|]/g, '\\$&'))
    .join('[^/]*');
  const expression = new RegExp(`^${source}$`);
  return (url) => exec(expression, url) !== null;
}
