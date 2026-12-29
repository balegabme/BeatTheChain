// The page after a run: the big number, every wait, the receipt, the comparisons and the transactions.
import { actionOf, can } from './actions.js';
import { card, hand } from './card.js';
import { txUrl } from './chains.js';
import { compareRun } from './compare.js';
import { curve } from './curve.js';
import { waitFact } from './facts.js';
import { ownBlocks, sampleBlock } from './inside.js';
import { mine, remember, versus } from './mine.js';
import { giveBack } from './run-wallets.js';
import { sound } from './sound.js';
import { stage } from './stage.js';
import { tags } from './tag.js';
import {
  $,
  coins,
  copy,
  esc,
  label,
  link,
  said,
  setBoard,
  short,
  show,
  some,
  stats,
  title,
  touch,
  usd,
  wait,
} from './ui.js';

// Parts of the page. Each gets `run`, which finish() puts together, and returns HTML.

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
    row(packs ? some(out.counts[i], 'payment') : `${action.done} #${i + 1}`, wait(out.waits[i]), hash),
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

function page(run) {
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
        <div class="row">${next}<button id="back">Other chain</button><button id="copy">Copy result</button><button id="save">${touch ? 'Share picture' : 'Save picture'}</button></div></div></div>
    ${out.error ? `<p class="err">Stopped early: ${esc(out.error)}</p>` : ''}
    <div class="lane" id="lane" tabindex="0" role="group" aria-label="Your run. Use the arrow keys to step through it"></div>
    <p class="hint">${hint(run)}</p>
    <section class="band split" id="inside"></section>
    <section class="band split"><div><h2>${place.head}</h2><p class="lead">${place.text}</p></div><div>${place.chart}</div></section>
    <section class="band money">${everyWait(run)}<div>${receipt(run)}
      <p class="small">${sim ? `On the main network this run would have cost ${usd(sim.cost, sim.prices)}, with the example fee.` : 'Test coins are free and worth nothing.'}</p>
      <p id="refund" class="small" role="status"></p></div></section>
    <section class="band split"><div><h2>${packs ? 'The same payment elsewhere' : `One ${action.one} on every chain`}</h2>${versusAll.fact}
      <p class="small">Usual waits of earlier real runs, timed by the browser or script that made them.${packs ? ` The ${chain.name} time also counts the wait to be packed.` : ''}</p></div>
      <div><div id="cmp">${versusAll.chart}</div>${real ? transactions(run) : ''}</div></section></div>`;
}

// What the page does once it is there

/** The picture and the bars show the same transactions, so choosing one marks it in both. */
function linkPictures({ chain, out, packs, real }) {
  const lane = $('#lane');
  let showBlock = () => {};
  if (real) showBlock = ownBlocks($('#inside'), chain, out.hashes);
  else sampleBlock($('#inside'), chain, 'Nothing was sent, so there is no block of yours. ');
  const area = $('#waits');
  const strip = [...(area?.children ?? [])];
  // The bracket in the picture spans the whole wait of a payment, the bars only the time on the chain.
  const about = (waits) => ({
    html: (i) =>
      `<b>${wait(waits[i])}</b>${packs ? some(out.counts[i], 'payment') : `#${i + 1}`}${real ? `<u>${short(out.hashes[i])}</u>` : ''}`,
    href: (i) => (real && out.hashes[i] ? txUrl(chain, out.hashes[i]) : null),
    onPick: (i) => {
      strip.forEach((el, k) => el.classList.toggle('on', k === i));
      showBlock(i);
    },
  });
  const overLane = tags(lane, about(out.felt));
  stage.onBlocks((blocks) => {
    if (!lane.isConnected) return;
    const { left } = lane.getBoundingClientRect();
    overLane.place(blocks.slice(0, out.waits.length).map((b) => ({ ...b, x: b.x - left })));
  });
  if (!area) return;
  const overBars = tags(area, about(out.waits));
  const most = Math.max(...out.waits);
  const placeBars = () =>
    overBars.place(
      strip.map((el, i) => ({
        x: el.offsetLeft,
        w: el.offsetWidth,
        h: (area.clientHeight * out.waits[i]) / most,
      })),
    );
  new ResizeObserver(placeBars).observe(area);
}

/** The race screen fades out over the result. */
function fadeOut(old) {
  if (!old) return;
  old.classList.add('leaving');
  old.setAttribute('aria-hidden', 'true');
  document.body.append(old);
  setTimeout(() => old.remove(), 350);
}

async function copyResult(button, { chain, out, action, real }) {
  const proof = real ? `. ${new URL(txUrl(chain, out.hashes[0]), location.href)}` : ' (simulated)';
  const text = `${label(chain)}: my ${action.many} were confirmed in ${wait(out.medianMs)}${proof}\nTry it: ${location.origin}/${location.hash}`;
  said(button, (await copy(text)) ? 'Copied' : 'Could not copy');
}

async function savePicture(button, { chain, act, action, out, packs, real, value, unit }) {
  const sent = some(out.waits.length, packs ? 'transaction' : action.one, packs ? undefined : action.many);
  const picture = await card({
    chain: chain.name,
    what: `Usual wait for one ${action.one}`,
    value,
    unit,
    waits: out.waits,
    note: packs ? `${some(out.landed ?? out.confirmed, 'payment')} in ${sent}` : sent,
    simulated: !real,
  });
  const chainName = chain.name.toLowerCase().replace(/ /g, '-');
  const file = `${chainName}-${act}-${value}${unit}${real ? '' : '-simulated'}.png`;
  const done = await hand(picture, file, touch);
  if (done) said(button, done);
}

async function saveRun({ chain, act, out }) {
  const { medianMs, waits, hashes, taps } = out;
  try {
    const r = await fetch('/api/results', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chainId: chain.id, action: act, medianMs, waits, hashes, taps }),
    });
    const answer = await r.json();
    if (!answer.chains) throw new Error(answer.error);
    setBoard(answer.chains);
  } catch (e) {
    $('#cmp')?.insertAdjacentHTML('afterend', `<p class="err">This run was not saved: ${esc(e.message)}</p>`);
  }
}

/** Sends the unused coins back and fills in the last lines of the receipt. */
async function refund(chain, wallet, { payFee, funded = 0n }) {
  const status = $('#refund');
  const again = $('#again');
  const used = $('#used');
  const returned = $('#returned');
  const fill = (a, b) => {
    if (!used) return; // a run without results has no receipt
    used.textContent = a;
    returned.textContent = b;
  };
  if (!wallet.to) {
    status.textContent = 'The unused coins stay in this browser for your next run.';
    fill('', 'Kept for the next run');
    return;
  }
  again.disabled = true;
  status.textContent = 'Returning unused coins';
  try {
    const { refunded = 0n, hash } = await giveBack(chain, wallet, payFee);
    status.innerHTML = refunded
      ? `Unused coins returned.${link(chain, hash, 'See the transaction')}`
      : 'The leftover was too small to return.';
    fill(coins(refunded - funded, chain), coins(refunded, chain));
  } catch (e) {
    status.textContent = `The refund did not go through (${e.message}). The start page lets you try again.`;
    fill('Unknown', 'Not yet');
  }
  again.disabled = false;
}

function noAnswer(chain, out, wallet, go) {
  show(`<div class="screen"><h1>${chain.name} did not answer</h1><p class="lead">${esc(out.error || 'No confirmation came back.')}</p>
    <p id="refund" class="small" role="status"></p><div class="row"><button class="main" id="again">Back to start</button></div></div>`);
  stage.scene('wait');
  sound.stop();
  $('#again').onclick = go.home;
  return wallet && refund(chain, wallet, { payFee: false });
}

/** `wallet` belongs to a real run and is null for a simulated one, which has `sim`: { prices, used, back, cost, left }. */
export async function finish(chain, out, wallet, act, go, sim) {
  if (!out.medianMs) return noAnswer(chain, out, wallet, go);
  const real = !!wallet;
  const [value, unit] = wait(out.medianMs).split(' ');
  const saved = { chain: chain.id, act, ms: out.medianMs, at: Date.now(), hash: out.hashes[0] };
  const run = {
    chain,
    act,
    action: actionOf(act),
    out,
    packs: act === 'hits',
    real,
    sim,
    value,
    unit,
    offerReal: !real && can(chain, act) && !chain.bare,
    personal: real ? versus(mine(), saved, wait) : '',
  };
  if (real) remember(saved);
  sound.result(out.taps, out.landed ?? out.confirmed);
  title(`${wait(out.medianMs)} on ${chain.name}${real ? '' : ', simulated'}`);
  const race = $('.pad');
  show(page(run));
  linkPictures(run);
  stage.scene('result');
  fadeOut(race);
  $('#back').onclick = go.home;
  if (run.offerReal) $('#real').onclick = () => go.real(chain, act);
  else $('#again').onclick = () => (real ? go.real(chain, act) : go.sim(chain, act));
  $('#copy').onclick = (e) => copyResult(e.target, run);
  $('#save').onclick = (e) => savePicture(e.target, run);
  if (!real) return;
  // A run that broke off leaves out its slowest transaction, so it would make the chain look faster.
  if (!out.error) saveRun(run);
  await refund(chain, wallet, { payFee: out.confirmed > 0, funded: out.funded });
}
