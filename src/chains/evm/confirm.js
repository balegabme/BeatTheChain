// Sends a signed transaction and waits for its receipt.
import { call } from './rpc.js';
import { GIVE_UP_MS, sleep } from '../util.js';
import { lost, rpc } from '../rpc.js';

const SYNC_MS = 30_000; // the node answers once the transaction is in a block

// Public RPCs often answer from a node that is a block behind, so our own transactions are remembered here.
export const nextNonce = new Map();
export const nonceOf = async (chain, a) =>
  Math.max(
    Number(BigInt(await call(chain, 'eth_getTransactionCount', [a, 'latest']))),
    nextNonce.get(chain.id + a) ?? 0,
  );

const ok = (r) => {
  if (BigInt(r.status) !== 1n) throw new Error('A transaction failed on the chain');
  return r;
};

/** A public address has many servers behind it. One that is a block behind does not know the coins of a new wallet yet. */
const behind = (e) => /insufficient funds|nonce too high/i.test(e.message);

/**
 * Resolves to the block number when the user would see "confirmed". `first` is the answer to an earlier transaction
 * that went out at the same moment. This one cannot be mined before it, so asking sooner would only load the RPC.
 */
export async function confirm(chain, tx, mode, first) {
  const r = await waitFor(chain, tx, mode, first);
  const known = nextNonce.get(chain.id + tx.from) ?? 0;
  nextNonce.set(chain.id + tx.from, Math.max(known, tx.nonce + 1));
  return Number(ok(r).blockNumber);
}
async function waitFor(chain, { raw, hash }, mode, first) {
  let deadline = performance.now() + GIVE_UP_MS;
  if (mode.sync) {
    let r;
    try {
      r = await call(chain, 'eth_sendRawTransactionSync', [raw], SYNC_MS);
    } catch (e) {
      if (!lost(e)) mode.sync = false; // after a lost request the next one may still work
    }
    if (r?.transactionHash) return r;
  }
  let retryAt = performance.now() + 3000;
  try {
    await call(chain, 'eth_sendRawTransaction', [raw]);
  } catch (e) {
    // Neither a dropped connection nor a server that is behind ends the run. The same signed transaction goes out again and the clock keeps running.
    if (lost(e) || behind(e)) retryAt = performance.now() + 250;
    else if (!/known|exists|nonce too low|already/i.test(e.message)) throw e;
    // Either it is mined already, or another transaction took its number.
    if (/nonce too low/i.test(e.message)) deadline = performance.now() + 15_000;
  }
  await first?.catch(() => {});
  let gap = chain.pollMs ?? 60;
  let receipt;
  while (performance.now() < deadline) {
    try {
      const r = await call(chain, 'eth_getTransactionReceipt', [hash]);
      if (r) receipt = r;
    } catch {
      gap = Math.min(1000, gap * 2);
    }
    if (receipt) return receipt;
    if (performance.now() > retryAt) {
      // Taking this long is unusual on most chains. The RPC may have lost the transaction, so hand it in again.
      retryAt = performance.now() + 3000;
      for (const url of [chain.rpc, chain.backup])
        if (url) rpc(url, 'eth_sendRawTransaction', [raw]).catch(() => {});
    }
    await sleep(gap);
  }
  throw new Error('The transaction was not confirmed in time');
}
