// Small helpers for all kinds of chains.

export const RUN_MS = 10_000;
export const GIVE_UP_MS = 60_000;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null;
};
export const b64 = (bytes) => btoa(String.fromCharCode(...bytes));
export const unb64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
export const maxTx = (chain) => Math.min(120, Math.max(4, Math.ceil(RUN_MS / chain.fastMs) + 2));

const BURST = 5;
/** How many transactions go out at once. */
export const eachOf = (action) => (action === 'burst' ? BURST : 1);
/** The shortest time between two bursts. Solana's public node allows about four sends a second. */
export const paceOf = (chain, action) => (action !== 'burst' ? 0 : chain.svm ? 1500 : 500);
/** How many transactions a run must be able to pay for. */
export const txCount = (chain, action) =>
  action === 'burst'
    ? BURST * (Math.ceil(RUN_MS / Math.max(chain.fastMs, paceOf(chain, action))) + 1)
    : maxTx(chain);
