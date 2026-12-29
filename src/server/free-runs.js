// Counts the free runs. A visitor gets a few per hour on each chain, and paying the same run again is no new run.
import { makeLimits } from './limits.js';

const HOUR_MS = 3600_000;
const TOP_UPS = 2; // more payments to the same run, for when the gas price rises before it starts

export function makeFreeRuns({ perVisitor, perChain, now = Date.now }) {
  const limits = makeLimits({ perVisitor, perChain, now });
  const paid = new Map(); // address of a run -> { at, left }, the top-ups it can still get
  const nameOf = (chainId, ip) => `${ip} ${chainId}`;

  /** Milliseconds until this visitor can start a free run on the chain. */
  const next = (chainId, ip) => limits.wait(nameOf(chainId, ip));

  /** Counts one payment. Returns a function that takes it back, for when nothing was sent. */
  function count(chainId, address, ip) {
    for (const [a, run] of paid) if (run.at <= now() - HOUR_MS) paid.delete(a);
    const run = paid.get(address);
    if (run?.left) {
      run.left--;
      return () => {
        run.left++;
      };
    }
    const takeBack = limits.take(nameOf(chainId, ip), chainId);
    paid.set(address, { at: now(), left: TOP_UPS });
    return () => {
      paid.delete(address);
      takeBack();
    };
  }
  return { next, count };
}
