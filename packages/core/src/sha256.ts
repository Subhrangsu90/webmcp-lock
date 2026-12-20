/**
 * Synchronous SHA-256. The browser's own `crypto.subtle` is asynchronous, and a page script can
 * patch Promise.prototype to change what an `await` returns. Doing it in one step avoids that and
 * leaves no moment between checking a tool and registering it.
 */
import { byteLength, encode, numberToString, Words } from './primordials';

// The standard's constants: fractional parts of the roots of the first 64 primes.
const INITIAL = new Words(8);
const ROUND = new Words(64);
for (let n = 2, count = 0; count < 64; n++) {
  let divisor = 2;
  while (n % divisor) divisor++;
  if (divisor < n) continue;
  if (count < 8) INITIAL[count] = (n ** (1 / 2) % 1) * 2 ** 32;
  ROUND[count++] = (n ** (1 / 3) % 1) * 2 ** 32;
}

const rotate = (word: number, bits: number) => (word >>> bits) | (word << (32 - bits));

/** Lowercase hex SHA-256 of the text as UTF-8. */
export function sha256(text: string): string {
  const bytes = encode(text);
  const length = byteLength(bytes);
  // Room for the text, a marker bit and the 64-bit length, in blocks of 16 words.
  const size = ((length + 72) >> 6) * 16;
  const message = new Words(size);
  for (let i = 0; i < length; i++) message[i >> 2]! |= bytes[i]! << (24 - (i % 4) * 8);
  message[length >> 2]! |= 0x80 << (24 - (length % 4) * 8);
  message[size - 1] = length * 8;

  const state = new Words(8);
  for (let i = 0; i < 8; i++) state[i] = INITIAL[i]!;
  const w = new Words(64);
  for (let block = 0; block < size; block += 16) {
    let a = state[0]!, b = state[1]!, c = state[2]!, d = state[3]!;
    let e = state[4]!, f = state[5]!, g = state[6]!, h = state[7]!;
    for (let i = 0; i < 64; i++) {
      if (i < 16) w[i] = message[block + i]!;
      else {
        const x = w[i - 15]!, y = w[i - 2]!;
        w[i] =
          w[i - 16]! + w[i - 7]! +
          (rotate(x, 7) ^ rotate(x, 18) ^ (x >>> 3)) +
          (rotate(y, 17) ^ rotate(y, 19) ^ (y >>> 10));
      }
      const t =
        h + (rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25)) + ((e & f) ^ (~e & g)) + ROUND[i]! + w[i]!;
      const u = (rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22)) + ((a & b) ^ (a & c) ^ (b & c));
      h = g; g = f; f = e; e = (d + t) | 0;
      d = c; c = b; b = a; a = (t + u) | 0;
    }
    state[0]! += a; state[1]! += b; state[2]! += c; state[3]! += d;
    state[4]! += e; state[5]! += f; state[6]! += g; state[7]! += h;
  }

  let hex = '';
  for (let i = 0; i < 8; i++) {
    let word = numberToString(state[i]!, 16);
    while (word.length < 8) word = `0${word}`;
    hex += word;
  }
  return hex;
}
