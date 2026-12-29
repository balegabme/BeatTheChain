// The real block a transaction landed in, read from the test network: every transaction in it, in the order of the block.
import { ledger, solanaMarks, evmBlock } from './blocks.js';
import { call, get } from './read.js';
import { sleep } from '../../chains/util.js';

const TRIES = 6;
async function evm(chain, hash) {
  const ask = async (method, params) => {
    try {
      return await call(chain.rpc, method, params);
    } catch (e) {
      if (!chain.backup) throw e;
      return call(chain.backup, method, params);
    }
  };
  const number = (await ask('eth_getTransactionReceipt', [hash])).blockNumber;
  const [head, b] = await Promise.all([
    ask('eth_blockNumber', []),
    ask('eth_getBlockByNumber', [number, true]),
  ]);
  // Some chains confirm before the block is complete, so wait until the next one has begun.
  return { ...evmBlock(b), done: BigInt(head) > BigInt(number) };
}
async function stellar(chain, hash) {
  const { ledger: n } = await get(`${chain.horizon}/transactions/${hash}`);
  return { ...(await ledger(chain.horizon, await get(`${chain.horizon}/ledgers/${n}`))), done: true };
}
async function solana(chain, hash) {
  const { slot } = await call(chain.rpc, 'getTransaction', [
    hash,
    { commitment: 'confirmed', maxSupportedTransactionVersion: 1 },
  ]);
  const b = await call(chain.rpc, 'getBlock', [
    slot,
    {
      transactionDetails: 'accounts',
      maxSupportedTransactionVersion: 1,
      rewards: false,
      commitment: 'confirmed',
    },
  ]);
  return { ...solanaMarks(b, slot), done: true };
}

const saved = new Map();
/** { number, at, count, full, marks: [kind, width, hash] }. `full` is the share of the gas limit used, or null where a chain has no useful limit. */
export function blockOf(chain, hash) {
  const key = `${chain.id}${hash}`;
  if (saved.has(key)) return saved.get(key);
  const found = (async () => {
    for (let i = 1; ; i++) {
      try {
        const { done, ...b } = await (chain.svm ? solana : chain.xlm ? stellar : evm)(chain, hash);
        // A quiet chain may not start a next block, so the last tries accept the newest one.
        if (b.marks.some((m) => m[2] === hash) && (done || i > 3)) return b;
      } catch (e) {
        if (i >= TRIES) throw e;
      }
      if (i >= TRIES) throw new Error('Block not found');
      await sleep(900);
    }
  })();
  saved.set(key, found);
  if (saved.size > 300) saved.delete(saved.keys().next().value);
  found.catch(() => saved.delete(key));
  return found;
}
