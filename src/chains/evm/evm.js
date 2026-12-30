// EVM chains: prepares, refunds and checks a run.
import { isAddress as isEvmAddress, keccak256 } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { CALLS, JOIN } from './arena.js';
import { confirm, nextNonce, nonceOf } from './confirm.js';
import { quote } from './quote.js';
import { call, estimate } from './rpc.js';
import { sleep } from '../util.js';
import { ARENA } from '../deployed.js';
export { confirm } from './confirm.js';
export { quote } from './quote.js';

export const address = (key) => privateKeyToAccount(key).address;
export const isAddress = (a) => isEvmAddress(a);
export const balance = async (chain, a) => BigInt(await call(chain, 'eth_getBalance', [a, 'latest']));

export const isHash = (h) => /^0x[0-9a-f]{64}$/.test(h);

/** Signs everything first, so the clock only sees the network. */
export async function prepare(chain, key, q, mode, action = 'send') {
  const account = privateKeyToAccount(key);
  // New coins can take a moment to become visible, and on Monad to become spendable.
  for (let i = 0; i < 10 && (await balance(chain, account.address)) < (q.enough * 9n) / 10n; i++)
    await sleep(1000);
  if (chain.settleMs) await sleep(chain.settleMs);
  const sign = async (nonce, gas, to, data) => {
    const raw = await account.signTransaction({
      type: 'eip1559',
      chainId: chain.id,
      nonce,
      gas,
      maxFeePerGas: q.maxFee,
      maxPriorityFeePerGas: q.tip,
      to,
      value: 0n,
      data,
    });
    return { raw, hash: keccak256(raw), from: account.address, nonce };
  };
  let nonce = await nonceOf(chain, account.address);
  if (q.setup) {
    const tx = await sign(nonce, q.setup, ARENA, JOIN);
    await confirm(chain, tx, mode); // also finds out whether the node can answer with the receipt
    mode.setup = tx.hash;
    nonce++;
  }
  const act = CALLS[action];
  const txs = [];
  for (let i = 0; i < q.n; i++) {
    txs.push(await sign(nonce + i, q.gas, act ? ARENA : account.address, act?.data(i)));
  }
  return txs;
}

const priceOf = (q) => (q.maxFee * 3n) / 4n; // 1.5x the current price, fixed, so the maths is exact

/** Sends `value` coins, or everything if `value` is null. Returns what was sent. */
export async function send(chain, key, to, value, data) {
  let bump = 1n;
  for (let i = 0; ; i++) {
    try {
      return await sendOnce(chain, key, to, value, data, bump);
    } catch (e) {
      // Refused before it was sent: the RPC still shows an older balance.
      const refused = /insufficient|exceeds.*balance/i.test(e.message);
      // A refund can be repeated safely, because it only ever empties the wallet.
      const dropped = value === null && /not confirmed in time/.test(e.message);
      // A stuck transaction holds this wallet's next number. Paying more replaces it.
      const stuck = /underpriced/i.test(e.message);
      if (i === 4 || !(refused || dropped || stuck)) throw e;
      if (stuck || dropped) bump *= 2n;
      await sleep(2500);
    }
  }
}
async function sendOnce(chain, key, to, value, data, bump) {
  const account = privateKeyToAccount(key);
  const q = await quote(chain, account.address);
  const gasPrice = priceOf(q) * bump;
  // Contract wallets need more gas than a plain transfer.
  let gas = q.gas;
  try {
    const e = await estimate(chain, account.address, to, data, 1n);
    if (e > gas) gas = (e * 13n) / 10n;
  } catch {
    /* the usual amount will do */
  }
  if (value === null) {
    // Wait until the RPC has seen our last transaction, or the balance is too high and the refund gets dropped.
    const seen = async () =>
      Number(BigInt(await call(chain, 'eth_getTransactionCount', [account.address, 'latest'])));
    for (let i = 0, good = 0; i < 20 && good < 2; i++) {
      if ((await seen()) >= (nextNonce.get(chain.id + account.address) ?? 0)) good++;
      else good = 0;
      if (good < 2) await sleep(400);
    }
    value = (await balance(chain, account.address)) - gas * gasPrice - q.l1;
  }
  if (value <= 0n) return { sent: 0n };
  const nonce = await nonceOf(chain, account.address);
  const raw = await account.signTransaction({
    type: 'legacy',
    chainId: chain.id,
    nonce,
    gas,
    gasPrice,
    to,
    value,
    data,
  });
  const hash = keccak256(raw);
  await confirm(chain, { raw, hash, from: account.address, nonce }, { sync: true });
  return { sent: value, hash };
}

/** Throws unless every hash is a successful action of this kind from one wallet. */
export async function verify(chain, hashes, action = 'send') {
  const act = CALLS[action];
  const same = (a, b) => a?.toLowerCase() === b.toLowerCase();
  const right = (x) =>
    act
      ? same(x.to, ARENA) && x.logs.some((l) => same(l.address, ARENA) && l.topics[0] === act.event)
      : same(x.to, x.from);
  const rs = await Promise.all(hashes.map((h) => call(chain, 'eth_getTransactionReceipt', [h])));
  if (rs.some((x) => !x || BigInt(x.status) !== 1n || x.from !== rs[0].from || !right(x)))
    throw new Error('Transactions not found');
}
/** Live average time between blocks, used by the simulation. */
export async function blockMs(chain) {
  const head = await call(chain, 'eth_getBlockByNumber', ['latest', false]);
  const n = Number(BigInt(head.number));
  const back = Math.min(200, n);
  const old = await call(chain, 'eth_getBlockByNumber', ['0x' + (n - back).toString(16), false]);
  return Math.max(10, (Number(BigInt(head.timestamp) - BigInt(old.timestamp)) * 1000) / back);
}
