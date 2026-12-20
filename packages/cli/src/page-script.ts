import { readFile } from 'node:fs/promises';

/** Reads a packaged browser script and puts `value`, which must be JSON, in its one gap. */
export async function fillPageScript(file: string, gap: string, value: string): Promise<string> {
  const parts = (await readFile(new URL(file, import.meta.url), 'utf8')).split(gap);
  if (parts.length !== 2) throw new Error(`The packaged ${file} is damaged. Reinstall webmcp-lock.`);
  return parts.join(value);
}
