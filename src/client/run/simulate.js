// A race in which nothing is sent. It has the rhythm of the real chain, with waits that vary a little.
import { RUN_MS, median, sleep } from '../../chains/engine.js';

const CLOSES_EARLY_MS = 500; // the clock starts half a second after a block
const SENT_BEFORE_MS = 2000; // payments made later than this miss the block

/** Single transactions, one after another. `step` is the usual wait. */
export const simulate = (step) => async (on) => {
  const waits = [];
  const start = performance.now();
  const now = () => performance.now() - start;
  let confirmed = 0;
  while (now() < RUN_MS) {
    const sent = now();
    on.sent(sent);
    await sleep(step * (0.9 + Math.random() ** 2 * 0.35));
    const done = now();
    waits.push(done - sent);
    on.confirmed(done, null);
    if (done <= RUN_MS) confirmed++;
  }
  return { waits, hashes: [], confirmed, landed: waits.length, medianMs: median(waits) };
};

/** Payments packed into one transaction per block. `step` is the time between blocks. */
export const simulatePacked = (step) => async (on, hits) => {
  const waits = [];
  const lags = [];
  const start = performance.now();
  const now = () => performance.now() - start;
  let landed = 0;
  let confirmed = 0;
  for (let block = 1; now() < RUN_MS || landed < hits.length; block++) {
    const close = block * step - CLOSES_EARLY_MS;
    await sleep(close - SENT_BEFORE_MS - now());
    const packed = hits.slice(landed);
    if (!packed.length) {
      await sleep(Math.min(close, RUN_MS) - now());
      continue;
    }
    const sent = now();
    on.sent(sent, packed.length);
    await sleep(close - now());
    const done = now();
    waits.push(done - sent);
    lags.push(...packed.map((at) => done - at));
    landed += packed.length;
    on.confirmed(done, null, packed.length);
    if (done <= RUN_MS) confirmed += packed.length;
  }
  return { waits, hashes: [], confirmed, landed, medianMs: median(lags) ?? step };
};
