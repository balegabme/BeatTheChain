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

/** Whether a chain gets one full transaction per block instead of several small ones. Stellar takes one per account and ledger. */
export const packs = (chain) => !!chain.xlm;
/** How many transactions go out at once on the other chains. */
export const BURST = 5;
/** The shortest time between two bursts. */
export const paceOf = (chain) => chain.paceMs ?? 500;
/** How many transactions a run in bursts must be able to pay for: all that fit in, and one burst to spare. */
export const txCount = (chain) => BURST * (Math.ceil(RUN_MS / Math.max(chain.fastMs, paceOf(chain))) + 1);
