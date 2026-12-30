// The HTML of the page after a run.
import { esc, some, wait } from '../lib/words.js';
import { coins, label, short, usd } from '../lib/format.js';
import { stats } from '../lib/state.js';
import { link, touch } from '../lib/ui.js';
import { waitFact } from '../lib/facts.js';
import { compareRun } from '../parts/compare.js';
import { curve } from '../parts/curve.js';

// Each part gets `run`, which finish() puts together, and returns HTML.

const slip = (name, tag, rows) =>
  `<div class="slip"><header><b>${name}</b><span>${tag}</span></header><table class="bill">${rows
    .map(([what, value, kind = '']) => `<tr class="${kind}"><td>${what}</td><td>${value}</td></tr>`)
    .join('')}</table></div>`;

function receipt({ chain, out, action, real, sim }) {
  const landed = some(out.landed ?? out.hashes.length, action.one, action.many);
  if (real)
    return slip('Receipt', label(chain), [
      ['Paid in', coins(out.funded, chain)],
      [`${landed} and the fees`, '<span id="used">Counting</span>'],
      ['Returned', '<span id="returned">On its way</span>', 'sum'],
    ]);
  const { prices } = sim;
  const both = (units) => `${coins(units, prices)}<small>${usd(units, prices)}</small>`;
  return slip('Receipt', 'Simulated', [
    ['You paid', both(prices.total)],
    [landed, both(-sim.used)],
    ['Sending the rest back', both(-prices.transfer)],
    ['Platform fee', both(-prices.fee)],
    ['Back in your wallet', both(sim.back), 'sum'],
    ['Demo balance', coins(sim.left, prices)],
  ]);
}

/** One bar per transaction, in the order they were sent. */
function everyWait({ out: { waits }, action, packs }) {
  const sorted = [...waits].sort((a, b) => a - b);
  const most = sorted.at(-1);
  const heading = packs ? 'Chain time only' : waits.length < 4 ? 'Your waits' : `Every ${action.one}`;
  const bar = (ms) => `<i style="--h:${(ms / most) * 100}%"${ms === most ? ' class="most"' : ''}></i>`;
  // Two or three bars of about the same height say less than the numbers under them.
  const bars =
    waits.length < 4
      ? ''
      : `<div class="waits" id="waits" tabindex="0" role="group" aria-label="Your waits. Use the arrow keys to read them">${waits.map(bar).join('')}</div>`;
  const ninety = sorted[Math.ceil(waits.length * 0.9) - 1];
  const [fastest, slowest] = [wait(sorted[0]), wait(most)];
  const range =
    fastest === slowest
      ? `<span>Wait <b>${slowest}</b></span>`
      : `<span>Fastest <b>${fastest}</b></span><span>Slowest <b>${slowest}</b></span>`;
  return `<div class="every"><h2>${heading}</h2>
    ${packs ? '<p class="lead">From sending each transaction to its confirmation, without the wait to be packed.</p>' : ''}
    ${bars}
    <p class="meters"><span>Sent <b>${waits.length}</b></span>${range}${waits.length > 9 ? `<span>9 of 10 within <b>${wait(ninety)}</b></span>` : ''}</p>
  </div>`;
}

function transactions({ chain, out, action, packs }) {
  const row = (name, ms, hash) =>
    `<li><span>${name}</span><span>${ms}</span>${link(chain, hash, short(hash))}</li>`;
  const list = out.hashes.map((hash, i) =>
    row(
      packs ? some(out.counts[i], action.one, action.many) : `${action.done} #${i + 1}`,
      wait(out.waits[i]),
      hash,
    ),
  );
  if (out.setup) list.unshift(row('Setup', '', out.setup));
  return `<details><summary>See your ${some(out.hashes.length, 'transaction')} on chain</summary><ol class="txs">${list.join('')}</ol></details>`;
}

function hint({ real }) {
  if (!real) return 'Your whole run, simulated at the usual speed of this chain.';
  const how = touch
    ? 'Slide along the blocks, then tap the label to open your transaction'
    : 'Click a block to open your transaction';
  return `<b>Dark bricks are main network traffic, added for scale.</b> ${how}.`;
}

export function page(run) {
  const { chain, act, action, out, packs, real, sim, value, unit, offerReal, personal } = run;
  const place = curve(stats(chain.id, act).all, out.medianMs, {
    chain: chain.name,
    many: action.many,
    sim: !real,
  });
  const versusAll = compareRun(chain, out.medianMs, act, !real);
  const what = `Your ${action.many} were confirmed`;
  const lead = real
    ? `<b>The usual wait for one ${action.one}.</b> Real transactions on ${label(chain)}.`
    : `<b>The usual wait for one ${action.one}, simulated.</b> Nothing was sent.`;
  const next = offerReal
    ? '<button class="main" id="real">Now with real test coins</button>'
    : `<button class="main" id="again">${real ? 'Run again' : 'Simulate again'}</button>`;
  return `<div class="screen result">
    <div class="hero"><h1 class="clock done"><span class="sr">${what} in </span><b>${value}</b><small>${unit}</small></h1>
      <div class="beside"><p class="lead">${lead} ${waitFact(out.medianMs)} ${personal}</p>
        <div class="row">${next}<button id="back">Other chain</button><button id="save">${touch ? 'Share picture' : 'Save picture'}</button></div></div></div>
    ${out.error ? `<p class="err">Stopped early: ${esc(out.error)}</p>` : ''}
    <div class="lane" id="lane" tabindex="0" role="group" aria-label="Your run. Use the arrow keys to step through it"></div>
    <p class="hint">${hint(run)}</p>
    <section class="band split" id="inside"></section>
    <section class="band split"><div><h2>${place.head}</h2><p class="lead">${place.text}</p></div><div>${place.chart}</div></section>
    <section class="band money">${everyWait(run)}<div>${receipt(run)}
      <p class="small">${sim ? `On the main network this run would have cost ${usd(sim.cost, sim.prices)}, with the example fee.` : 'Test coins are free and worth nothing.'}</p>
      <p id="refund" class="small" role="status"></p></div></section>
    <section class="band split"><div><h2>${packs ? `The same ${action.one} elsewhere` : `One ${action.one} on every chain`}</h2>${versusAll.fact}
      <p class="small">Usual waits of earlier real runs, timed by the browser or script that made them.${packs ? ` The ${chain.name} time also counts the wait to be packed.` : ''}</p></div>
      <div><div id="cmp">${versusAll.chart}</div>${real ? transactions(run) : ''}</div></section></div>`;
}
