// Calls to an EVM node, with a second node to fall back on.
import { toHex } from 'viem';
import { sleep } from '../util.js';
import { lost, rpc } from '../rpc.js';

/** Some of RISE's servers refuse reads while they build blocks. Asking again reaches another one. */
async function again(ask) {
  for (let left = 10; ; left--) {
    try {
      return await ask();
    } catch (e) {
      if (!left || !/does not support this method/i.test(e.message)) throw e;
      await sleep(120);
    }
  }
}
async function patiently(ask) {
  for (let wait = 1000; ; wait *= 2) {
    try {
      return await ask();
    } catch (e) {
      if (wait > 4000 || !lost(e)) throw e;
      await sleep(wait);
    }
  }
}
/** Requests of the race itself. They have their own way to deal with a busy node. */
const RACE = /^eth_(sendRawTransaction|getTransactionReceipt)/;

/** Uses the backup RPC only while the main one limits us or is down. Without a backup, reads before and after the race wait and ask again. */
export async function call(chain, method, params, timeout) {
  if (!chain.backup && !RACE.test(method))
    return patiently(() => again(() => rpc(chain.rpc, method, params, timeout)));
  try {
    return await again(() => rpc(chain.rpc, method, params, timeout));
  } catch (e) {
    if (!chain.backup || !/exceeded|rate|limit|too many|RPC answered|fetch|network/i.test(e.message)) throw e;
    return rpc(chain.backup, method, params);
  }
}
/** Reads from a contract. */
export const read = (chain, to, data) => call(chain, 'eth_call', [{ to, data }, 'latest']);
export const estimate = async (chain, from, to, data, value) =>
  BigInt(await call(chain, 'eth_estimateGas', [{ from, to, data, value: value && toHex(value) }]));
