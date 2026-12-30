import { workOf } from './actions.js';
import { describe } from './evm/describe.js';
import * as evm from './evm/evm.js';
import * as stellar from './stellar/stellar.js';
import { HITS_RUN_MS, LAST_HIT_MS, LEDGER_MS, SEND_AT, START_AFTER, beat } from './stellar/ledger-beat.js';
import { MAX_OPS } from './stellar/transaction.js';
import * as svm from './solana/solana.js';
import { RUN_MS, eachOf, median, paceOf, sleep, txCount } from './util.js';
export { LAST_HIT_MS, RUN_MS, median, sleep };
/** How long a run lasts. Stellar closes a ledger every 5 seconds, so its packed payments get more time. */
export const runMs = (action) => (action === 'hits' ? HITS_RUN_MS : RUN_MS);

const kind = (chain) => (chain.svm ? svm : chain.xlm ? stellar : evm);
export const addressOf = (chain, key) => kind(chain).address(key);
export const isAddress = (chain, a) => kind(chain).isAddress(a);
export const isHash = (chain, h) => kind(chain).isHash(h);
export const balance = (chain, a) => kind(chain).balance(chain, a);
export const quote = (chain, a, action = 'send') =>
  kind(chain).quote(chain, a, workOf(action), txCount(chain, action));
export const send = (chain, key, to, value, data) => kind(chain).send(chain, key, to, value, data);
/** Solana and Stellar: a payment for the player's wallet to sign, as bytes. */
export const draft = (chain, from, to, value) => kind(chain).draft(chain, from, to, value);
/** Solana and Stellar: sends what the wallet signed, given in base64, and returns the hash. */
export const broadcast = (chain, raw) => kind(chain).broadcast(chain, raw);
export async function verify(chain, hashes, action = 'send') {
  // The node that answers may be a few blocks behind.
  for (let i = 0; ; i++) {
    try {
      return await kind(chain).verify(chain, hashes, workOf(action));
    } catch (e) {
      if (i === 5) throw e;
      await sleep(1000);
    }
  }
}
export { describe }; // EVM only, Solana and Stellar use their own explorers
export const friendbot = stellar.friendbot;
export const blockMs = (chain) => kind(chain).blockMs(chain);

/**
 * What one race shares between its transactions. prepare() makes it and each kind of chain fills in its part.
 * @typedef {object} Mode
 * @property {boolean} sync EVM: the server can answer with the receipt right away
 * @property {boolean} many several transactions go out at once
 * @property {string} [setup] hash of the transaction that readied the wallet
 * @property {{ready: Promise, on: Function, close: Function}} [socket] Solana: the open connection
 * @property {number} [closed] Stellar hits: when a ledger last closed, on the performance.now() clock
 * @property {(count: number) => object} [pack] Stellar hits: signs a transaction with this many payments
 */

/**
 * Signs everything first, so the clock only sees the network.
 * Games, swaps and mints need one setup transaction per wallet. It is sent here, before the clock, and its hash is in `mode.setup`.
 */
export async function prepare(chain, key, q, action = 'send') {
  /** @type {Mode} */
  const mode = { sync: true };
  mode.many = eachOf(action) > 1;
  const txs = await kind(chain).prepare(chain, key, q, mode, workOf(action));
  return { mode, txs, each: eachOf(action), pace: paceOf(chain, action) };
}

/** Closes the connection of a race that will not start, or has ended. */
export const release = ({ mode }) => mode.socket?.close();

/**
 * Sends `each` transactions at the same moment, waits until all are confirmed, and sends the next ones, but not
 * sooner than `pace` ms after the last. `on.confirmed` is called once per block.
 */
export async function race(chain, { txs, mode, each = 1, pace = 0 }, on = {}) {
  const waits = [];
  const hashes = [];
  const start = performance.now();
  let inTime = 0;
  let error = null;

  /** Reports the answers from one block, in the order the transactions were sent. */
  function seal(answers, sent) {
    if (!answers.length) return;
    const last = answers.at(-1).at;
    answers.sort((a, b) => a.i - b.i);
    for (const { at, hash } of answers) {
      waits.push(Math.round((at - sent) * 10) / 10);
      hashes.push(hash);
      if (at - start <= RUN_MS) inTime++;
    }
    const { hash } = answers[0];
    on.confirmed?.(last - start, { hash, ms: last - sent, n: hashes.length, count: answers.length });
  }

  for (let next = 0; next < txs.length && !error; next += each) {
    const sent = performance.now();
    if (sent - start >= RUN_MS) break;
    const group = txs.slice(next, next + each);
    on.sent?.(sent - start, group.length);
    let block;
    let answers = [];
    let first;
    const all = group.map(async (tx, i) => {
      const landedIn = await kind(chain).confirm(chain, tx, mode, i ? first : undefined);
      const at = performance.now();
      if (landedIn !== block) seal(answers.splice(0), sent);
      block = landedIn;
      answers.push({ i, at, hash: tx.hash });
    });
    first = all[0];
    const failed = (await Promise.allSettled(all)).find((r) => r.reason);
    seal(answers, sent);
    error = failed?.reason.message ?? null;
    await sleep(Math.max(0, sent + pace - performance.now()));
  }
  release({ mode });
  return { waits, hashes, confirmed: inTime, medianMs: median(waits), error };
}

/**
 * The race where the player's hits are the payload. `hits` holds the time of each hit since the start.
 * One transaction per ledger, sent just before it closes, with every hit made since the last one.
 * `medianMs` is the median time from a hit to its confirmation.
 */
export async function chase(chain, { mode }, hits, on = {}) {
  const waits = [];
  const hashes = [];
  const lags = [];
  const start = performance.now();
  const now = () => performance.now() - start;
  let landed = 0;
  let inTime = 0;
  let error = null;
  const closed = mode.closed - start;
  while (now() < HITS_RUN_MS || landed < hits.length) {
    const into = (now() - closed) % LEDGER_MS;
    if (landed === hits.length || (now() < HITS_RUN_MS && (into < SEND_AT || into > SEND_AT + 250))) {
      await sleep(20);
      continue;
    }
    const count = Math.min(MAX_OPS, hits.length - landed);
    const sent = now();
    const tx = mode.pack(count);
    on.sent?.(sent, count);
    try {
      await stellar.confirm(chain, tx);
    } catch (e) {
      error = e.message;
      break;
    }
    const done = now();
    for (const t of hits.slice(landed, landed + count)) lags.push(done - t);
    landed += count;
    if (done <= HITS_RUN_MS) inTime += count;
    waits.push(Math.round((done - sent) * 10) / 10);
    hashes.push(tx.hash);
    on.confirmed?.(done, { hash: tx.hash, ms: done - sent, n: hashes.length, count });
  }
  return { waits, hashes, landed, confirmed: inTime, medianMs: median(lags), error };
}
/** Starts listening for ledgers early, so a hits race can time its first transaction well. */
export const listen = (chain) => {
  if (chain.xlm) beat(chain, 6).catch(() => {});
};
/** The moment to start a hits race: half a second after a ledger closes, so that three more close during the run. */
export const startOf = ({ closed }, notBefore) =>
  closed + START_AFTER + Math.max(0, Math.ceil((notBefore - closed - START_AFTER) / LEDGER_MS)) * LEDGER_MS;

/** Pays the platform fee if the run worked, then sends everything left to `to`. */
export async function settle(chain, key, to, payFee) {
  if (chain.settleMs) await sleep(chain.settleMs);
  const fee = BigInt(chain.feeWei ?? 0);
  if (payFee && fee > 0n && chain.feeTo) {
    const me = addressOf(chain, key);
    const q = await quote(chain, me);
    if ((await balance(chain, me)) > fee + q.network / BigInt(q.n)) await send(chain, key, chain.feeTo, fee);
  }
  const r = await send(chain, key, to, null);
  return { refunded: r.sent, hash: r.hash };
}
