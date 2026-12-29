// Builds and signs Solana transactions by hand, since only a few instructions are needed.
import { hexToBytes } from 'viem';
import { ed25519 } from '@noble/curves/ed25519.js';
import { address, b58, unb58 } from './address.js';
import { b64 } from '../util.js';

/** Instruction data: numbers become bytes, bigints become 8 bytes. */
export const bytes = (...parts) =>
  new Uint8Array(
    parts.flatMap((p) => {
      if (typeof p === 'number') return [p];
      if (typeof p !== 'bigint') return [...p];
      const v = new DataView(new ArrayBuffer(8));
      v.setBigUint64(0, p, true);
      return [...new Uint8Array(v.buffer)];
    }),
  );
/** Accounts are written as 'address', with 'w' for writable and 's' for signer: ['abc', 'ws']. */
export const ix = (program, accounts, data) => ({
  program,
  accounts: accounts.map((a) => (Array.isArray(a) ? a : [a, ''])),
  data,
});

/** Writes the message that gets signed, and lists who has to sign it. */
function compile(payer, instructions, hash) {
  const all = new Map([[payer, { s: true, w: true }]]);
  const add = (a, f) => {
    const x = all.get(a) ?? { s: false, w: false };
    all.set(a, { s: x.s || f.includes('s'), w: x.w || f.includes('w') });
  };
  for (const i of instructions) i.accounts.forEach(([a, f]) => add(a, f));
  for (const i of instructions) add(i.program, '');
  const rank = (x) => (x.s ? 0 : 2) + (x.w ? 0 : 1);
  const list = [...all].sort((a, b) => rank(a[1]) - rank(b[1]));
  const at = new Map(list.map(([a], i) => [a, i]));
  const signers = list.filter(([, x]) => x.s);
  const len = (n) => (n < 128 ? [n] : [(n & 127) | 128, n >> 7]);
  const message = new Uint8Array([
    signers.length,
    signers.filter(([, x]) => !x.w).length,
    list.filter(([, x]) => !x.s && !x.w).length,
    ...len(list.length),
    ...list.flatMap(([a]) => [...unb58(a)]),
    ...unb58(hash),
    ...len(instructions.length),
    ...instructions.flatMap((i) => [
      at.get(i.program),
      ...len(i.accounts.length),
      ...i.accounts.map(([a]) => at.get(a)),
      ...len(i.data.length),
      ...i.data,
    ]),
  ]);
  return { message, signers: signers.map(([a]) => a) };
}
const envelope = (message, signatures) =>
  new Uint8Array([signatures.length, ...signatures.flatMap((s) => [...s]), ...message]);

/** Builds and signs a transaction. The first key pays. */
export function build(keys, instructions, hash) {
  const { message, signers } = compile(address(keys[0]), instructions, hash);
  const byAddress = new Map(keys.map((k) => [address(k), k]));
  const signatures = signers.map((a) => ed25519.sign(message, hexToBytes(byAddress.get(a))));
  return { raw: b64(envelope(message, signatures)), hash: b58(signatures[0]) };
}

/** A transaction with an empty place for each signature, for a wallet to fill in. */
export function unsigned(payer, instructions, hash) {
  const { message, signers } = compile(payer, instructions, hash);
  return envelope(
    message,
    signers.map(() => new Uint8Array(64)),
  );
}
