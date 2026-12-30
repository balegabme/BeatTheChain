// Compares chains: the bars, the sentence above them, and the chains we have not measured.
import { can, workOf } from '../../chains/actions.js';
import { ratioFact, times } from '../lib/facts.js';
import { chains, stats } from '../lib/state.js';
import { some, wait } from '../lib/words.js';

/** Packed payments and bursts are compared with a plain transfer on the other chains. */
export const likeFor = (act) => (act === 'hits' ? 'send' : workOf(act));

const FEWEST_RUNS = 3; // a chain needs this many before the headline names it
const bySpeed = (a, b) => a.medianMs - b.medianMs;

/** One row per measured chain, fastest first: { c, medianMs, runs, now, note }. */
export const usualWaits = (act, current) =>
  chains
    .map((c) => ({ c, ...stats(c.id, likeFor(act)), now: c === current }))
    .filter((r) => r.medianMs)
    .sort(bySpeed);

/**
 * What the full width of the chart stands for. A chain far slower than all others would squeeze their bars
 * to nothing, so its bar is cut.
 */
export function scaleOf(rows) {
  const [slowest, second = slowest] = rows.map((r) => r.medianMs).sort((a, b) => b - a);
  return slowest > second * 2.5 ? second * 1.6 : slowest;
}

/** `pick` turns the names into buttons that choose the chain. */
export function bars(rows, pick = false) {
  const full = scaleOf(rows);
  const row = ({ c, medianMs, runs, now, note }) => {
    const small = note ?? (runs ? some(runs, 'run') : '');
    const kind = `${now ? 'now' : ''}${medianMs > full ? ' cut' : ''}`;
    const name = pick ? `<button data-chain="${c.id}">${c.name}</button>` : c.name;
    return `<li class="${kind}" style="--w:${Math.min(1, medianMs / full)}"><b>${name}</b><i></i><span>${wait(medianMs)}${small && ` <small>${small}</small>`}</span></li>`;
  };
  return `<ol class="cmp">${rows.map(row).join('')}</ol>`;
}

/** The chains without a measured run, with the only thing we know about them. */
export function unmeasured(act) {
  const rest = chains
    .filter((c) => c.blockMs && !stats(c.id, likeFor(act)).medianMs)
    .sort((a, b) => a.blockMs - b.blockMs);
  if (!rest.length) return '';
  const list = rest.map((c) => `<span>${c.name} ${wait(c.blockMs)}</span>`).join(', ');
  return `<p class="small rest">Not measured yet, time between blocks: ${list}</p>`;
}

/** The chosen chain against the fastest one, or against the slowest if it is the fastest itself. */
export function gap(all) {
  const rows = all.filter((r) => r.note || r.runs >= FEWEST_RUNS);
  if (rows.length < 2) return '';
  const [fast] = rows;
  const slow = fast.now ? rows.at(-1) : (rows.find((r) => r.now) ?? rows.at(-1));
  const ratio = slow.medianMs / fast.medianMs;
  const fact = ratioFact(ratio);
  return `<p class="fact"><b>${fast.c.name} is ${times(ratio)} faster than ${slow.c.name}.</b>${fact ? ` ${fact}` : ''}</p>`;
}

/** The usual wait on every chain, with this run in its place. */
export function compareRun(chain, ms, act, simulated) {
  const mine = { c: chain, medianMs: ms, now: true, note: simulated ? 'simulated' : 'this run' };
  const others = usualWaits(act).filter((r) => r.c !== chain && can(r.c, likeFor(act)));
  const rows = [mine, ...others].sort(bySpeed);
  return { chart: bars(rows), fact: simulated ? '' : gap(rows) };
}
