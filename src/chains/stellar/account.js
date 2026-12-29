// Stellar accounts: addresses, balances and the test faucet.
import { bytesToHex, hexToBytes } from 'viem';
import { ed25519 } from '@noble/curves/ed25519.js';
import { b64, unb64 } from '../util.js';
import { rpc } from '../rpc.js';
import * as x from './xdr.js';

export const address = (key) => x.encodeAddress(ed25519.getPublicKey(hexToBytes(key)));
export const isAddress = (a) => {
  try {
    x.decodeAddress(a);
    return true;
  } catch {
    return false;
  }
};
export const isHash = (h) => typeof h === 'string' && /^[0-9a-f]{64}$/.test(h);
/** A second account made from the first key, so there is nothing extra to save. */
export const childKey = (key, name) => bytesToHex(x.hash(x.concat(hexToBytes(key), x.text(name))));

/** Balance and transaction number, straight from the ledger. Null if the account does not exist. */
export async function state(chain, a) {
  const key = b64(x.concat(x.int(0), x.account(a)));
  const { entries } = await rpc(chain.rpc, 'getLedgerEntries', { keys: [key] });
  if (!entries?.length) return null;
  const v = new DataView(unb64(entries[0].xdr).buffer);
  return { balance: v.getBigInt64(40), sequence: v.getBigInt64(48) }; // after the entry type and the account id
}
export const balance = async (chain, a) => (await state(chain, a))?.balance ?? 0n;

/** Friendbot gives a new testnet account 10,000 XLM. */
export async function friendbot(chain, a) {
  const res = await fetch(`${chain.friendbot}/?addr=${a}`);
  if (!res.ok) throw new Error(`Friendbot answered ${res.status}`);
}
