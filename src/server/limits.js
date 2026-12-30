// How often something may happen in an hour, for one visitor and for one chain: a free run or a saved result.
import { HttpError } from './http-error.js';

const HOUR_MS = 3600_000;

export function makeLimits({ perVisitor, perChain = Infinity, now = Date.now }) {
  const used = new Map(); // who -> the uses of the last hour, as { at }
  const recent = (who) => {
    const list = (used.get(who) ?? []).filter((use) => use.at > now() - HOUR_MS);
    if (list.length) used.set(who, list);
    else used.delete(who);
    return list;
  };
  const nameOf = (visitor) => `visitor ${visitor}`;

  /** How long the visitor has to wait, in milliseconds. 0 means not at all. */
  function wait(visitor) {
    const list = recent(nameOf(visitor));
    return list.length < perVisitor ? 0 : list.at(-perVisitor).at + HOUR_MS - now();
  }
  /** Counts one use and returns a function that takes it back, for when it came to nothing. */
  function take(visitor, chainId) {
    const chain = `chain ${chainId}`;
    if (wait(visitor)) throw new HttpError(429, 'You reached the limit for this hour');
    if (recent(chain).length >= perChain)
      throw new HttpError(429, 'Too many visitors on this chain. Try again in an hour');
    const use = { at: now() };
    const both = [nameOf(visitor), chain];
    for (const who of both) used.set(who, [...recent(who), use]);
    return () => {
      for (const who of both)
        used.set(
          who,
          recent(who).filter((u) => u !== use),
        );
    };
  }
  return { take, wait };
}
