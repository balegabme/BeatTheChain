// Solana: prices, prepares, refunds and checks a run.
import { address } from './address.js';
import { build, unsigned } from './transaction.js';
import {
  MEMO,
  MOVE_COST,
  SWAP,
  WSOL,
  burn,
  closeToken,
  move,
  openToken,
  pay,
  tokenAccount,
  trade,
  wrap,
} from './programs.js';
import { blockhash, listen, submit } from './confirm.js';
import { BURST, txCount } from '../util.js';
import { rpc } from '../rpc.js';
import { SOL } from '../deployed.js';
export { address, isAddress, isHash } from './address.js';
export { confirm } from './confirm.js';

export const balance = async (chain, a) =>
  BigInt((await rpc(chain.rpc, 'getBalance', [a, { commitment: 'confirmed' }])).value);

const FEE = 5000n; // lamports per signature
const rentMin = async (chain) => BigInt(await rpc(chain.rpc, 'getMinimumBalanceForRentExemption', [0]));
const tokenRent = async (chain) => BigInt(await rpc(chain.rpc, 'getMinimumBalanceForRentExemption', [165]));

export async function quote(chain, _address, action = 'send') {
  const n = txCount(chain);
  const fee = BigInt(chain.feeWei ?? 0);
  // The wallet must keep a small minimum balance while it is in use. It comes back with the leftovers.
  let network = BigInt(n + 2) * FEE + (await rentMin(chain));
  // Two token accounts, some wrapped SOL to trade, and the transactions that open and close them. Closing returns the deposit.
  if (action !== 'send') network += 2n * (await tokenRent(chain)) + WRAP + 2n * FEE;
  const usual = { each: FEE, other: action === 'send' ? FEE : FEE * 3n };
  return { n, fee, usual, network, total: network + fee, enough: network + fee };
}

const WRAP = 200_000n;
const TRADE = 10_000n; // lamports
const SALES = BigInt(Math.ceil(BURST / 2));

/** The wallet's token balances: null means the account does not exist. */
async function tokens(chain, me) {
  const r = await rpc(chain.rpc, 'getMultipleAccounts', [
    [WSOL, SOL.gold].map((m) => tokenAccount(me, m)),
    { encoding: 'jsonParsed', commitment: 'confirmed' },
  ]);
  const [sol, gold] = r.value.map((a) => (a ? BigInt(a.data.parsed.info.tokenAmount.amount) : null));
  return { sol, gold };
}
const amountOf = async (chain, a) =>
  BigInt((await rpc(chain.rpc, 'getTokenAccountBalance', [a, { commitment: 'confirmed' }])).value.amount);

export async function prepare(chain, key, q, mode, action = 'send') {
  const me = address(key);
  let make = (i) => [pay(me, me, BigInt(i + 1))]; // The amount differs each time, because identical transactions count as one.
  if (action !== 'send') {
    const [has, sol, gold] = await Promise.all([
      tokens(chain, me),
      amountOf(chain, SOL.solVault),
      amountOf(chain, SOL.goldVault),
    ]);
    // Selling a little less than was bought keeps the wallet from running out.
    const bought = (((gold * TRADE) / (sol + TRADE)) * 97n) / 100n;
    // The swaps of a burst can arrive in any order, so the wallet needs GOLD for the most sales one can hold.
    const need = action === 'game' ? MOVE_COST * BigInt(q.n) : bought * SALES;
    const short = (has.gold ?? 0n) < need;
    const top = (has.sol ?? 0n) < WRAP / 2n;
    if (has.sol === null || has.gold === null || top || short) {
      mode.setup = await submit(
        chain,
        [key],
        [
          openToken(me, me, WSOL),
          openToken(me, me, SOL.gold),
          ...(top ? wrap(me, WRAP - (has.sol ?? 0n)) : []),
          ...(short ? [trade(me, true, TRADE * SALES)] : []),
        ],
      );
    }
    make =
      action === 'game'
        ? (i) => move(me, i)
        : (i) => [trade(me, i % 2 === 0, (i % 2 === 0 ? TRADE : bought) - BigInt(i))]; // back and forth
  }
  mode.socket = listen(chain);
  await mode.socket.ready;
  const hash = await blockhash(chain);
  return Array.from({ length: q.n }, (_, i) => build([key], make(i), hash));
}

export async function send(chain, key, to, value) {
  const me = address(key);
  if (value === null) {
    // Closing the token accounts returns their deposit. GOLD is worthless, so it is burned.
    const has = await tokens(chain, me);
    const list = [
      ...(has.gold ? [burn(me, SOL.gold, has.gold)] : []),
      ...(has.gold !== null ? [closeToken(me, SOL.gold)] : []),
      ...(has.sol !== null ? [closeToken(me, WSOL)] : []),
    ];
    if (list.length) await submit(chain, [key], list);
    value = (await balance(chain, me)) - FEE;
  }
  if (value <= 0n) return { sent: 0n };
  return { sent: value, hash: await submit(chain, [key], [pay(me, to, value)]) };
}

/** A payment for the player's own wallet to sign. */
export const draft = async (chain, from, to, value) =>
  unsigned(from, [pay(from, to, value)], await blockhash(chain));
export const broadcast = (chain, raw) =>
  rpc(chain.rpc, 'sendTransaction', [raw, { encoding: 'base64', preflightCommitment: 'confirmed' }]);

export async function verify(chain, hashes, action = 'send') {
  const txs = await Promise.all(
    hashes.map((h) =>
      rpc(chain.rpc, 'getTransaction', [
        h,
        { commitment: 'confirmed', encoding: 'json', maxSupportedTransactionVersion: 0 },
      ]),
    ),
  );
  const keys = (t) => t.transaction.message.accountKeys;
  const payer = txs[0] && keys(txs[0])[0];
  const right = (k) =>
    action === 'swap'
      ? k.includes(SWAP) && k.includes(SOL.pool)
      : action === 'game'
        ? k.includes(MEMO) && k.includes(SOL.treasury)
        : k.length === 2;
  if (txs.some((t) => !t || t.meta.err || keys(t)[0] !== payer || !right(keys(t))))
    throw new Error('Transactions not found');
}

export async function blockMs(chain) {
  const s = await rpc(chain.rpc, 'getRecentPerformanceSamples', [5]);
  return (s.reduce((a, x) => a + x.samplePeriodSecs, 0) * 1000) / s.reduce((a, x) => a + x.numSlots, 0);
}
