// The player's own real runs. They stay in this browser.
import { clear, read, write } from '../lib/store.js';

const KEY = 'btc-my-runs';
const KEPT = 40;
export const mine = () => read(KEY) ?? [];
export const remember = (run) => write(KEY, [run, ...mine()].slice(0, KEPT));
export const forget = () => clear(KEY);

/** How a new run compares with the player's earlier ones of the same kind, newest first. Empty when there are none. */
export function versus(list, run, say) {
  const same = list.filter((r) => r.chain === run.chain && r.act === run.act);
  if (!same.length) return '';
  if (run.ms < Math.min(...same.map((r) => r.ms))) return 'Your fastest run here so far.';
  const d = run.ms - same[0].ms;
  return Math.abs(d) < 1
    ? 'As fast as your last run here.'
    : `${say(Math.abs(d))} ${d < 0 ? 'faster' : 'slower'} than your last run here.`;
}
export const ago = (ms) => {
  const m = Math.floor(ms / 60_000);
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  return m < 1
    ? 'just now'
    : h < 1
      ? `${m} min ago`
      : d < 1
        ? `${h} h ago`
        : `${d} ${d === 1 ? 'day' : 'days'} ago`;
};
