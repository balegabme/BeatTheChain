// How often something may happen in an hour, for one visitor and for one chain: a faucet payment or a saved result.
const HOUR_MS = 3600_000;

export function makeLimits({ perVisitor, perChain = Infinity, now = Date.now }) {
  const used = new Map(); // who -> the payments of the last hour, as { at }
  const recent = (who) => {
    const list = (used.get(who) ?? []).filter((payment) => payment.at > now() - HOUR_MS);
    if (list.length) used.set(who, list);
    else used.delete(who);
    return list;
  };
  /** Counts one payment and returns a function that takes it back, for a payment that failed. */
  return function take(ip, chainId) {
    const visitor = `ip ${ip}`;
    const chain = `chain ${chainId}`;
    if (recent(visitor).length >= perVisitor) throw new Error('You reached the limit for this hour');
    if (recent(chain).length >= perChain) throw new Error('The faucet is busy. Try again in an hour');
    const payment = { at: now() };
    for (const who of [visitor, chain]) used.set(who, [...recent(who), payment]);
    return () => {
      for (const who of [visitor, chain])
        used.set(
          who,
          recent(who).filter((p) => p !== payment),
        );
    };
  };
}
