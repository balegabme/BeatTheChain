// What a run costs, in one form for the start page, the payment screen and the run.
import { actionOf, needsSetup } from '../../chains/actions.js';
import { LAST_HIT_MS, RUN_MS } from '../../chains/engine.js';
import { BURST, packs, txCount } from '../../chains/util.js';
import { roundMs } from './speed.js';

export const FEED_MS = 150; // on Stellar the page makes a payment, move, swap or mint this often

/** Prices of a run on the main network. Amounts are in the smallest unit of the coin. */
export async function readPrices(chain, act) {
  const r = await fetch(`/api/price?chain=${chain.id}&action=${act}`);
  const prices = await r.json();
  if (!r.ok) throw new Error(prices.error);
  for (const k of ['each', 'transfer', 'held', 'network', 'fee', 'total']) prices[k] = BigInt(prices[k]);
  return prices;
}

/** How many payments or actions a run will probably make. */
export function expected(chain, act) {
  if (packs(chain)) return Math.floor(LAST_HIT_MS / FEED_MS) + 1;
  const rounds = Math.max(1, Math.floor(RUN_MS / roundMs(chain, act)));
  return Math.min(txCount(chain), BURST * rounds);
}

/**
 * The parts of the cost.
 * @typedef {object} Cost
 * @property {string} one what is counted, for example "payment"
 * @property {string} many the same for more of them
 * @property {bigint} each price of one of them
 * @property {string} otherName the transactions around the run
 * @property {bigint} other their price
 * @property {bigint} fee our platform fee
 * @property {bigint} paid what was paid in
 * @property {object} coin what coins() needs, and the dollar price where there is one
 */
/** @returns {Cost} from the main network prices */
export const mainCost = (act, prices) => ({
  one: actionOf(act).one,
  many: actionOf(act).many,
  each: prices.each,
  otherName: 'Refund transfer',
  other: prices.transfer,
  fee: prices.fee,
  paid: prices.total,
  coin: prices,
});
/** @returns {Cost} from the quote of a real run */
export const testCost = (chain, act, quote, paid) => ({
  one: actionOf(act).one,
  many: actionOf(act).many,
  each: quote.usual.each,
  otherName: needsSetup(act) ? 'Setup and refund' : 'Refund transfer',
  other: quote.usual.other,
  fee: quote.fee,
  paid,
  coin: chain,
});
/** @param {Cost} cost */
export const sumOf = ({ each, other, fee }, count) => BigInt(count) * each + other + fee;
