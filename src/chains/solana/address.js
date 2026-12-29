// Base58, and the addresses and transaction ids written in it.
import { hexToBytes } from 'viem';
import { ed25519 } from '@noble/curves/ed25519.js';

const ABC = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function b58(bytes) {
  let n = 0n;
  let s = '';
  for (const b of bytes) n = n * 256n + BigInt(b);
  for (; n > 0n; n /= 58n) s = ABC[Number(n % 58n)] + s;
  for (const b of bytes) {
    if (b) break;
    s = '1' + s;
  }
  return s;
}
export function unb58(s) {
  let n = 0n;
  for (const c of s) {
    const i = ABC.indexOf(c);
    if (i < 0) throw new Error('Bad address');
    n = n * 58n + BigInt(i);
  }
  const out = [];
  for (; n > 0n; n /= 256n) out.unshift(Number(n % 256n));
  for (const c of s) {
    if (c !== '1') break;
    out.unshift(0);
  }
  return new Uint8Array(out);
}

export const address = (key) => b58(ed25519.getPublicKey(hexToBytes(key)));
export const isAddress = (a) => {
  try {
    return unb58(a).length === 32;
  } catch {
    return false;
  }
};
export const isHash = (h) => {
  try {
    return typeof h === 'string' && h.length < 100 && unb58(h).length === 64;
  } catch {
    return false;
  }
};
