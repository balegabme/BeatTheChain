// A race in which nothing is sent. It has the rhythm of the real chain, with waits that vary a little.
import { RUN_MS, median, sleep } from '../../chains/engine.js';
import { BURST } from '../../chains/util.js';

const CLOSES_EARLY_MS = 500; // the clock starts half a second after a block
const SENT_BEFORE_MS = 2000; // payments made later than this miss the block

/** Five transactions at once, then the next five, at least `pace` ms apart. `step` is the usual wait. */
export const simulate = (step, pace) => async (on) => {
  const waits = [];
  const start = performance.now();
  const now = () => performance.now() - start;
  let confirmed = 0;
  while (now() < RUN_MS) {
    const sent = now();
    on.sent(sent, BURST);
    await sleep(step * (0.9 + Math.random() ** 2 * 0.35));
    const done = now();
    for (let i = 0; i < BURST; i++) waits.push(done - sent);
    on.confirmed(done, null, BURST);
    if (done <= RUN_MS) confirmed += BURST;
    await sleep(Math.max(0, sent + pace - now()));
  }
  return { waits, hashes: [], confirmed, landed: waits.length, medianMs: median(waits) };
};

/** Everything made since the last block goes out as one transaction. `blockMs` is the time between blocks, `length` that of the run. */
export const simulatePacked = (blockMs, length) => async (on, hits) => {
  const step = Math.max(blockMs, length / 3); // the third block must not close before the last payment is made
  const waits = [];
  const lags = [];
  const start = performance.now();
  const now = () => performance.now() - start;
  let landed = 0;
  let confirmed = 0;
  for (let block = 1; now() < length || landed < hits.length; block++) {
    const close = block * step - CLOSES_EARLY_MS;
    await sleep(close - SENT_BEFORE_MS - now());
    const packed = hits.slice(landed);
    if (!packed.length) {
      await sleep(Math.min(close, length) - now());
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
    if (done <= length) confirmed += packed.length;
  }
  return { waits, hashes: [], confirmed, landed, medianMs: median(lags) ?? step };
};
