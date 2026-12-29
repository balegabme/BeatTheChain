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
