// Where a run lands among the earlier real runs on the same chain: a normal curve fitted to them, with every run as a tick.
import { some, wait } from '../lib/words.js';

export const ENOUGH = 5; // earlier runs needed before a curve says anything
const STEPS = 80; // points on the line

export function fitted(all) {
  const n = all.length;
  const mean = all.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(all.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1));
  return { n, mean, sd: Math.max(sd, mean * 0.005) }; // equal runs would leave no width to draw
}
/** -1 faster, 1 slower, 0 when the difference is too small to mean anything. */
export const verdict = (ms, { mean, sd }) =>
  Math.abs(ms - mean) < Math.max(1, sd * 0.25) ? 0 : Math.sign(ms - mean);

const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

/** Half the width of the chart, in ms. */
function reach(all, ms, { mean, sd }) {
  const away = [...all, ms].map((m) => Math.abs(m - mean));
  if (all.length < ENOUGH) return Math.max(...away, mean * 0.02) * 1.25;
  return sd * clamp(Math.max(...away) / sd + 0.2, 3.1, 6);
}

function draw(all, ms, name) {
  const f = fitted(all);
  const few = f.n < ENOUGH;
  const span = reach(all, ms, f);
  const low = f.mean - span;
  const high = f.mean + span;
  const x = (m) => clamp(50 + ((m - f.mean) / span) * 50, 0, 100).toFixed(2);
  const y = (m) => (100 - 96 * Math.exp(-(((m - f.mean) / f.sd) ** 2) / 2)).toFixed(2);
  const line = (a, b) =>
    Array.from({ length: STEPS + 1 }, (_, i) => a + ((b - a) * i) / STEPS)
      .map((m) => `${x(m)} ${y(m)}`)
      .join('L');
  const me = clamp(ms, low, high);
  const bell = `<svg viewBox="0 0 100 100" preserveAspectRatio="none">
    <path class="area" d="M${x(f.mean)} 100L${line(f.mean, me)}L${x(me)} 100z"/><path class="line" d="M${line(low, high)}"/></svg>`;
  const ticks = all.map((m) => `<u style="left:${x(m)}%" title="${wait(m)}"></u>`).join('');
  return `<div class="bell${few ? ' few' : ''}" role="img" aria-label="${name}: ${wait(ms)}. Average of ${some(f.n, 'earlier run')}: ${wait(f.mean)}">
    ${few ? '' : bell}${ticks}<i class="avg" style="left:50%"></i><i class="me" style="left:${x(ms)}%"></i>
    <b class="me" style="--x:${x(ms)}">${name} ${wait(ms)}${me === ms ? '' : ', off the chart'}</b>
    <span class="avg">${f.n > 1 ? 'Average' : 'Earlier run'} ${wait(f.mean)}</span><span>Faster</span><span>Slower</span></div>`;
}

function judge(all, ms, where) {
  const f = fitted(all);
  const side = verdict(ms, f);
  const slower = all.filter((m) => m > ms).length;
  const distance = side ? `${wait(Math.abs(ms - f.mean))} ${side < 0 ? 'below' : 'above'}` : 'Close to';
  let rank = 'None of them was slower';
  if (slower === f.n) rank = 'Faster than all of them';
  else if (slower) rank = `Faster than ${slower} of them`;
  return {
    head: ['Faster than average', 'About average', 'Slower than average'][side + 1],
    text: `${distance} the average of ${f.n} earlier runs ${where}. ${rank}. The curve is fitted to those runs, one tick each.`,
  };
}

/** { head, text, chart } for the page. `sim` is set for a simulated run. */
export function curve(all, ms, { chain, many, sim }) {
  const n = all.length;
  const where = `on ${chain}`;
  if (!n)
    return {
      head: 'The first run of its kind',
      text: `Nobody has saved a run with ${many} ${where} yet, so there is nothing to compare with.`,
      chart: '',
    };
  const chart = draw(all, ms, sim ? 'This simulation' : 'This run');
  const each = n > 1 ? ', one tick each' : '';
  if (sim)
    return {
      head: 'Where real runs land',
      text: `${some(n, 'real run')} ${where}${each}. The simulation varies ${n > 1 ? 'their usual' : 'that'} wait a little.`,
      chart,
    };
  if (n < ENOUGH)
    return {
      head: n > 1 ? 'Your run and the earlier ones' : 'Your run and the earlier one',
      text: `${some(n, 'earlier run')} ${where}${each}.`,
      chart,
    };
  return { ...judge(all, ms, where), chart };
}
