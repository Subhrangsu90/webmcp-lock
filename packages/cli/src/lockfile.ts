import { readFile } from 'node:fs/promises';
import type { Lockfile } from '@webmcp-lock/core';
import schema from '@webmcp-lock/core/schema';
import Ajv from 'ajv/dist/2020.js';

const validate = new Ajv({ allErrors: true, allowUnionTypes: true }).compile<Lockfile>(schema);

export class MissingLockError extends Error {}

/** Reads and checks a lockfile. Throws when it is missing or invalid. */
export async function readLock(file: string): Promise<Lockfile> {
  const text = await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
    throw error.code === 'ENOENT' ? new MissingLockError(`${file} does not exist`) : error;
  });
  let lock: unknown;
  try {
    lock = JSON.parse(text);
  } catch (error) {
    throw new Error(`${file} is not valid JSON: ${(error as Error).message}`);
  }
  if (!validate(lock)) {
    const problems = validate.errors!.map(
      ({ instancePath, message }) => `  ${instancePath || '(top level)'} ${message}`,
    );
    throw new Error(`${file} is not a valid lockfile:\n${problems.join('\n')}`);
  }
  const names = lock.tools.map(({ name }) => name);
  const repeated = names.find((name, index) => names.indexOf(name) !== index);
  if (repeated) throw new Error(`${file} lists "${repeated}" more than once`);
  if (lock.reportUri !== undefined && !URL.canParse(lock.reportUri, lock.origin)) {
    throw new Error(`${file} has a reportUri that is not a URL: ${lock.reportUri}`);
  }
  return lock;
}
