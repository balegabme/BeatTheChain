// How the page writes times, counts and text from outside.
import { actionOf } from '../../chains/actions.js';
import { BURST, packs } from '../../chains/util.js';

export const wait = (ms) =>
  ms < 999.5 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(ms < 9950 ? 1 : 0)} s`;
export const minutes = (ms) => {
  const n = Math.ceil(ms / 60_000);
  return n === 1 ? '1 minute' : `${n} minutes`;
};
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export const some = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const upper = (s) => s[0].toUpperCase() + s.slice(1);

/** How the transactions of a run follow each other. */
export const inTurn = (chain, act) => {
  const { many } = actionOf(act);
  return packs(chain) ? `${upper(many)}, packed into blocks` : `${BURST} ${many} at once, again and again`;
};
