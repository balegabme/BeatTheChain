// Finds the rhythm in which Stellar closes its ledgers, so a hits race can send just in time.
import { rpc } from '../rpc.js';

// A ledger closes about every 5 s. Measured on 2026-12-28: a transaction sent up to 3.5 s after a close makes the next one, a later one never did.
export const LEDGER_MS = 5000;
export const SEND_AT = 3000;
// A hits race starts half a second after a ledger closes and lasts until the third one after that.
const LEDGERS = 3;
export const START_AFTER = 500;
export const HITS_RUN_MS = LEDGERS * LEDGER_MS;
/** Payments made later than this would miss the last ledger of the race. */
export const LAST_HIT_MS = (LEDGERS - 1) * LEDGER_MS + SEND_AT - START_AFTER - 100;
const FRESH = 300_000;
let sightings = [];
let pending = null;
/**
 * The moment of the last close, from the times at which we saw ledgers close (oldest first).
 * We see each close 0.1 to 0.6 s late, so the earliest sighting on the 5 s beat is the best one.
 * Now and then a ledger closes 1 to 2 s late. Those stragglers are left out by staying near the middle sighting.
 */
export function beatOf(seen) {
  const last = seen.at(-1);
  const half = LEDGER_MS / 2;
  const off = seen
    .map((t) => ((((t - last + half) % LEDGER_MS) + LEDGER_MS) % LEDGER_MS) - half)
    .sort((a, b) => a - b);
  const best = off.find((o) => o >= off[(off.length - 1) >> 1] - 700);
  return last + best - (best > 0 ? LEDGER_MS : 0);
}
/** Waits until the next ledger closes. Asks every 0.2 s without waiting for the last answer, so one slow answer does no harm. */
const nextClose = (chain) =>
  (pending ??= new Promise((ok, no) => {
    const from = performance.now();
    let first = Infinity;
    let done = false;
    const id = setInterval(() => {
      if (performance.now() - from > 60_000) {
        clearInterval(id);
        return no(new Error('Stellar has not closed a ledger for a while. Try again later'));
      }
      rpc(chain.rpc, 'getLatestLedger', {}, 4000)
        .then(({ sequence }) => {
          if (sequence > first && !done) {
            done = true;
            clearInterval(id);
            sightings.push(performance.now());
            ok();
          }
          first = Math.min(first, sequence);
        })
        .catch(() => {});
    }, 200);
  }).finally(() => {
    pending = null;
  }));
/** Watches ledgers until there are enough recent sightings to know the beat, and returns it. */
export async function beat(chain, enough = 2) {
  for (;;) {
    sightings = sightings.filter((t) => performance.now() - t < FRESH);
    if (sightings.length >= enough) return beatOf(sightings);
    await nextClose(chain);
  }
}
