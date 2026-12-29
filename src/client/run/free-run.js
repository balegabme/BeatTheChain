// Free runs: the server pays the coins in, once per hour on each chain.

/** Milliseconds until the next free run, by chain id. Empty when the server does not answer. */
export const nextFreeRuns = () =>
  fetch('/api/free-runs')
    .then((r) => r.json())
    .catch(() => ({}));

export const askFaucet = (chain, act) =>
  fetch(`/api/faucet?chain=${chain.id}&action=${act}`)
    .then((r) => r.json())
    .catch(() => ({ ready: false, down: true }));

/** Asks for the coins of one run and returns the hash of the payment. */
export async function drip(chain, address, act) {
  const r = await fetch('/api/faucet', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chainId: chain.id, address, action: act }),
  });
  const { error, hash } = await r.json();
  if (error) throw new Error(error);
  return hash;
}
