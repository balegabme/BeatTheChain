import {
  encodeFunctionData,
  formatEther,
  isAddress as isEvmAddress,
  keccak256,
  parseAbi,
  parseEther,
  serializeTransaction,
  toEventSelector,
  toHex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { GIVE_UP_MS, maxTx, rpc, sleep, lost } from './common.js';
import { ARENA } from './deployed.js';

const arenaAbi = parseAbi([
  'function join()',
  'function attack()',
  'function mint() returns (uint256)',
  'function swap(bool,uint256,uint256) returns (uint256)',
  'function players(address) view returns (uint32,uint32,uint32,uint32,uint64,bool)',
]);
const encodeArena = (functionName, args) => encodeFunctionData({ abi: arenaAbi, functionName, args });
const JOIN = encodeArena('join');
const SYNC_MS = 30_000; // the node answers once the transaction is in a block
const PLAIN_GAS = 21_000n; // a transfer without data
/** Joined at deployment, so the price of an action is known before a player has a wallet with coins. */
const DEMO = '0x00000000000000000000000000000000DeaDBeef';
const CALLS = {
  game: {
    data: () => encodeArena('attack'),
    event: toEventSelector('Attack(address,uint256,uint256,uint256)'),
  },
  // Back and forth, so the wallet never runs out of either token.
  swap: {
    data: (i) => encodeArena('swap', [i % 2 === 0, parseEther('10'), 1n]),
    event: toEventSelector('Swap(address,bool,uint256,uint256)'),
  },
  mint: { data: () => encodeArena('mint'), event: toEventSelector('Transfer(address,address,uint256)') },
};

const ORACLE = '0x420000000000000000000000000000000000000F'; // tells the price of storing data on Ethereum
const oracleAbi = parseAbi(['function getL1Fee(bytes) view returns (uint256)']);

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
/** Uses the backup RPC only while the main one limits us or is down. */
async function call(chain, method, params, timeout) {
  try {
    return await again(() => rpc(chain.rpc, method, params, timeout));
  } catch (e) {
    if (!chain.backup || !/exceeded|rate|limit|too many|RPC answered|fetch|network/i.test(e.message)) throw e;
    return rpc(chain.backup, method, params);
  }
}
export const address = (key) => privateKeyToAccount(key).address;
export const isAddress = (a) => isEvmAddress(a);
export const balance = async (chain, a) => BigInt(await call(chain, 'eth_getBalance', [a, 'latest']));

/** Reads from a contract. */
const read = (chain, to, data) => call(chain, 'eth_call', [{ to, data }, 'latest']);
const estimate = async (chain, from, to, data, value) =>
  BigInt(await call(chain, 'eth_estimateGas', [{ from, to, data, value: value && toHex(value) }]));
const max = (a, b) => (a > b ? a : b);
const min = (a, b) => (a < b ? a : b);

/** What a layer 2 adds for storing one of our transactions on Ethereum. Doubled, because it moves. */
async function l1Fee(chain, tx) {
  if (!chain.opStack) return 0n;
  const sample = serializeTransaction({
    type: 'eip1559',
    chainId: chain.id,
    nonce: 100,
    value: 10n ** 15n,
    ...tx,
  });
  const data = encodeFunctionData({ abi: oracleAbi, functionName: 'getL1Fee', args: [sample] });
  try {
    return BigInt(await read(chain, ORACLE, data)) * 2n;
  } catch {
    return 0n; // no such fee here
  }
}
const suggestedTip = async (chain) => {
  try {
    return BigInt(await call(chain, 'eth_maxPriorityFeePerGas'));
  } catch {
    return 0n; // the chain has no tips
  }
};

/** What a run costs right now. `total` is the amount to fund. */
export async function quote(chain, address, action = 'send') {
  const act = CALLS[action];
  const pad = BigInt(chain.gasPad ?? 130);
  const works = act
    ? [0, 1].map((i) => estimate(chain, DEMO, ARENA, act.data(i)))
    : [estimate(chain, address, address)];
  const [gasPrice, wantedTip, setupGas, ...gasNeeded] = await Promise.all([
    call(chain, 'eth_gasPrice').then(BigInt),
    suggestedTip(chain),
    act ? joined(chain, address).then((yes) => (yes ? 0n : estimate(chain, address, ARENA, JOIN))) : 0n,
    ...works,
  ]);
  const most = gasNeeded.reduce(max);
  const gas = most === PLAIN_GAS ? most : (most * pad) / 100n;
  const setup = (setupGas * pad) / 100n;
  const maxFee = gasPrice * 2n;
  const tip = min(wantedTip, maxFee);
  const l1 = await l1Fee(chain, {
    gas,
    to: address,
    data: act?.data(0),
    maxFeePerGas: maxFee,
    maxPriorityFeePerGas: tip,
  });
  const n = maxTx(chain);
  const count = BigInt(n);
  // The run at 1.5 times today's price, the refund and the fee payment at the most we allow, and the setup.
  const need =
    count * ((gas * gasPrice * 3n) / 2n + l1) + 2n * (gas * maxFee + l1) + (setup ? setup * maxFee + l1 : 0n);
  // `minWei` is meant for a run of plain transfers, so it grows with the gas.
  const floor = (BigInt(chain.minWei ?? 0) * (count * gas + setup)) / (count * PLAIN_GAS);
  const network = max(need, floor);
  const fee = BigInt(chain.feeWei ?? 0);
  return {
    n,
    gas,
    setup,
    maxFee,
    tip,
    l1,
    fee,
    network,
    total: network + fee,
    enough: ((need + fee) * 8n) / 10n,
  };
}

/** Whether a wallet has done its setup, the last value that `players` returns. */
async function joined(chain, address) {
  const data = await read(chain, ARENA, encodeArena('players', [address]));
  return BigInt(`0x${data.slice(-64)}`) === 1n;
}
// Public RPCs often answer from a node that is a block behind, so our own transactions are remembered here.
const nextNonce = new Map();
const nonceOf = async (chain, a) =>
  Math.max(
    Number(BigInt(await call(chain, 'eth_getTransactionCount', [a, 'latest']))),
    nextNonce.get(chain.id + a) ?? 0,
  );

const ok = (r) => {
  if (BigInt(r.status) !== 1n) throw new Error('A transaction failed on the chain');
  return r;
};

/** Resolves when the user would see "confirmed". */
export async function confirm(chain, tx, mode) {
  const r = await waitFor(chain, tx, mode);
  nextNonce.set(chain.id + tx.from, tx.nonce + 1);
  return ok(r);
}
async function waitFor(chain, { raw, hash }, mode) {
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
    // A dropped connection does not end the run. The same signed transaction goes out again and the clock keeps running.
    if (lost(e)) retryAt = performance.now() + 250;
    else if (!/known|exists|nonce too low|already/i.test(e.message)) throw e;
    // Either it is mined already, or another transaction took its number.
    if (/nonce too low/i.test(e.message)) deadline = performance.now() + 15_000;
  }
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
    await confirm(chain, tx, { sync: true });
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
/** What one transaction did, read straight from the chain. Null while the RPC does not know it. */
export async function describe(chain, hash) {
  const r = await call(chain, 'eth_getTransactionReceipt', [hash]);
  if (!r) return null;
  const [tx, block] = await Promise.all([
    call(chain, 'eth_getTransactionByHash', [hash]),
    call(chain, 'eth_getBlockByNumber', [r.blockNumber, false]),
  ]);
  const log = r.logs.find((l) => l.address.toLowerCase() === ARENA.toLowerCase());
  const word = (i) => BigInt('0x' + log.data.slice(2 + i * 64, 66 + i * 64));
  const amount = (x) => Number(formatEther(x)).toFixed(2);
  let what =
    r.from === r.to
      ? 'Coins sent to the same wallet'
      : r.to?.toLowerCase() === ARENA.toLowerCase()
        ? 'Call to the Beat the chain contract'
        : 'Coins sent';
  if (tx?.input === JOIN) what = 'Setup: a character, test tokens and a first NFT';
  else if (log?.topics[0] === CALLS.game.event)
    what = `Game move: ${word(0)} damage, the monster has ${word(1)} HP left`;
  else if (log?.topics[0] === CALLS.swap.event)
    what = `Swap: ${amount(word(1))} ${word(0) ? 'tGOLD for' : 'tGEMS for'} ${amount(word(2))} ${word(0) ? 'tGEMS' : 'tGOLD'}`;
  else if (log?.topics[0] === CALLS.mint.event) what = `NFT mint: number ${BigInt(log.topics[3])}`;
  return {
    ok: BigInt(r.status) === 1n,
    what,
    block: Number(BigInt(r.blockNumber)),
    at: block ? Number(BigInt(block.timestamp)) * 1000 : null,
    from: r.from,
    to: r.to,
    value: BigInt(tx?.value ?? 0),
    gas: BigInt(r.gasUsed),
    raw: { transaction: tx, receipt: r },
  };
}
export const isHash = (h) => /^0x[0-9a-f]{64}$/.test(h);

/** Live average time between blocks, used by the simulation. */
export async function blockMs(chain) {
  const head = await call(chain, 'eth_getBlockByNumber', ['latest', false]);
  const n = Number(BigInt(head.number));
  const back = Math.min(200, n);
  const old = await call(chain, 'eth_getBlockByNumber', ['0x' + (n - back).toString(16), false]);
  return Math.max(10, (Number(BigInt(head.timestamp) - BigInt(old.timestamp)) * 1000) / back);
}
