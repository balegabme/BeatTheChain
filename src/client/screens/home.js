// The start page: pick a chain and what to send, see the usual waits, and read how a run works.
import { ACTIONS, actionOf, can, fits } from '../../chains/actions.js';
import { txUrl } from '../../chains/list.js';
import { BURST, packs } from '../../chains/util.js';
import { bars, gap, unmeasured, usualWaits } from '../parts/compare.js';
import { questionsList, stepsList } from './home-text.js';
import { sampleBlock } from '../parts/block-view.js';
import { costRows } from '../parts/cost-panel.js';
import { faucetLink } from '../parts/faucet-link.js';
import { showLeftovers } from '../parts/leftovers.js';
import { askFaucet, nextFreeRuns } from '../run/free-run.js';
import { ago, forget, mine } from '../run/my-runs.js';
import { sound } from '../sound/sound.js';
import { expected, mainCost, readPrices } from '../run/prices.js';
import { rhythm } from '../run/speed.js';
import { stage } from '../stage/stage.js';
import { read, write } from '../lib/store.js';
import { chains, stats } from '../lib/state.js';
import { $, app, show, title } from '../lib/ui.js';
import { minutes, wait } from '../lib/words.js';

const LAST = 'btc-last-pick';
const pick = { chain: null, act: 'send' };
let freeRuns = {}; // chain id -> milliseconds until the next free run
const dry = new Set(); // chain and action whose faucet is empty
const slug = (chain) => chain.name.toLowerCase().replace(/ /g, '-');

/** The address remembers the choice, so a link opens the same chain. Without one, the last choice comes back. */
function recall() {
  const [name, act] = (location.hash.slice(1) || read(LAST) || '').split('/');
  const chain = chains.find((c) => slug(c) === name);
  if (chain) {
    pick.chain = chain;
    if (ACTIONS.some((a) => a.id === act)) pick.act = act;
  }
  pick.chain ??= chains[0];
}
function keep() {
  const text = `${slug(pick.chain)}/${pick.act}`;
  history.replaceState(null, '', `#${text}`);
  write(LAST, text);
}

const page = () => `<div class="screen home">
    <div class="hero"><div><h1></h1><p class="lead">Send real test payments and time how long each one takes. For developers picking a chain.</p></div>
      <div class="aside"><aside class="cost" id="cost" aria-label="Cost of a run"><p></p><dl></dl></aside>
      <div class="row starts"><div><button id="go" class="main">Free run</button><small></small></div>
        <div><button id="wallet">Use my wallet</button><small></small></div>
        <div><button id="sim">Simulate</button><small></small></div></div></div></div>
    <div id="left"></div>
    <div class="lane"></div>
    <p class="key" aria-hidden="true"></p>
    <section class="choose">
      <div class="picks nets" role="group" aria-label="Chain">${chains.map((c) => `<button data-id="${c.id}"><b>${c.name}</b><small></small></button>`).join('')}</div>
      <div class="picks" role="group" aria-label="What to send">${ACTIONS.map((a) => `<button data-act="${a.id}">${a.name}</button>`).join('')}</div></section></div>
  <div id="yours"></div>
  <section class="band edge split" id="inside"></section>
  <section class="band edge split"><div><h2 id="board-name"></h2><div id="board-fact"></div></div><div id="board"></div></section>
  <section class="band edge"><h2>How a run works</h2><ol class="how">${stepsList()}</ol></section>
  <section class="band edge split asks"><h2>Questions</h2><div>${questionsList()}</div></section>
  <footer><b>Beat the chain</b><span>Test networks only</span><span>${chains.length} chains</span><a href="https://github.com/balegabme/BeatTheChain" target="_blank" rel="noopener">Code</a><span class="keys"><kbd>←</kbd> <kbd>→</kbd> change chain, <kbd>M</kbd> sound</span><button id="top">Back to top</button></footer>`;

const glide = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
const toTop = () => scrollTo({ top: 0, behavior: glide() });

// Parts that change with the chosen chain

async function showTraffic(chain) {
  const key = $('.key');
  key.innerHTML = '<span class="you">Yours</span>';
  const traffic = await stage.traffic(chain.id);
  if (!key.isConnected || chain !== pick.chain || !traffic) return;
  const { rate, per } = traffic;
  const n = Math.round(rate * per);
  const pace =
    n < 1 ? 'under 1 transaction' : n === 1 ? '1 transaction' : `${n.toLocaleString('en')} transactions`;
  key.innerHTML = `<span class="you">Yours</span><span class="pay">Payments</span><span class="call">App calls and trades</span>
    <em>${chain.name} main network: ${pace} a second${per > 1 ? `. One mark is ${per}` : ''}</em>`;
}

async function showCost(chain, act) {
  const box = $('#cost');
  box.style.visibility = 'hidden'; // keeps its place while the price is read
  const prices = await readPrices(chain, act).catch(() => null);
  if (!prices || !box.isConnected || chain !== pick.chain || act !== pick.act) return;
  box.style.visibility = '';
  box.firstChild.innerHTML = `What this would cost <span>on the ${chain.name} main network</span>`;
  box.lastChild.innerHTML = costRows(mainCost(act, prices), expected(chain, act), {
    sum: 'About',
    fee: 'Example fee',
  });
}

/** The red button is the one that works right away: a free run, or else the simulation. */
function showStart(chain, act) {
  const real = can(chain, act);
  const next = freeRuns[chain.id];
  const free = real && !chain.bare && chain.ownFaucet !== false && !dry.has(`${chain.id} ${act}`);
  const ready = free && !next;
  const button = (id, note, disabled = false) => {
    const el = $(id);
    el.disabled = disabled;
    el.nextElementSibling.textContent = note;
    return el;
  };
  button('#go', next ? `Next in ${minutes(next)}` : 'One every hour', !ready);
  $('#go').classList.toggle('main', ready);
  $('#go').parentElement.hidden = !free;
  const wallet = button('#wallet', real ? '' : 'Only for payments here', !real);
  if (real && chain.claim) wallet.nextElementSibling.innerHTML = faucetLink(chain);
  const sim = button('#sim', 'Demo wallet, no charge');
  sim.classList.toggle('main', !ready);
  sim.parentElement.style.order = ready ? 0 : -1;
}

/** Hides the free run when the faucet cannot pay for it. Without a clear answer the button stays as it is. */
async function checkFaucet(chain, act) {
  if (!can(chain, act) || chain.bare || chain.ownFaucet === false) return;
  const { ready, down } = await askFaucet(chain, act);
  if (down || ready === undefined) return;
  dry[ready ? 'delete' : 'add'](`${chain.id} ${act}`);
  if ($('#go') && chain === pick.chain && act === pick.act) showStart(chain, act);
}

function showPicks(chain, act) {
  for (const b of app.querySelectorAll('[data-act]')) {
    b.hidden = !fits(chain, b.dataset.act);
    b.setAttribute('aria-pressed', b.dataset.act === act);
  }
  for (const b of app.querySelectorAll('[data-id]')) {
    const c = chains.find((x) => x.id === Number(b.dataset.id));
    const usual = [act, 'send'].map((a) => stats(c.id, a).medianMs).find(Boolean);
    b.setAttribute('aria-pressed', c === chain);
    b.lastChild.textContent = usual ? wait(usual) : `${wait(c.blockMs ?? c.beatMs ?? 1000)} blocks`;
  }
  // On a phone the chains are a strip that scrolls sideways. Keep the chosen one in sight.
  const strip = $('.nets');
  const on = strip.querySelector('[aria-pressed=true]');
  if (strip.scrollWidth > strip.clientWidth)
    strip.scrollTo({ left: on.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2, behavior: glide() });
}

/** Stellar's bar measures a little more than the others. */
const packedNote = (rows) =>
  rows.some((r) => packs(r.c)) ? '<p class="small">Stellar\'s time includes the wait to be packed.</p>' : '';

function showBoard(chain, act) {
  const rows = usualWaits(act, chain);
  $('#board-name').textContent = `The usual wait for one ${actionOf(act).one}`;
  $('#board').innerHTML = bars(rows, true);
  $('#board-fact').innerHTML = gap(rows) + packedNote(rows) + unmeasured(act);
  for (const b of app.querySelectorAll('#board [data-chain]'))
    b.onclick = () => {
      choose(Number(b.dataset.chain));
      toTop();
    };
}

function draw() {
  if (!fits(pick.chain, pick.act)) pick.act = 'send';
  const { chain, act } = pick;
  keep();
  $('h1').textContent = `How fast is ${chain.name}?`;
  stage.scene('home', {
    packs: packs(chain),
    each: packs(chain) ? 1 : BURST,
    interval: rhythm(chain, act),
    reset: true,
  });
  sampleBlock($('#inside'), chain);
  showTraffic(chain);
  showCost(chain, act);
  showStart(chain, act);
  checkFaucet(chain, act);
  showPicks(chain, act);
  showBoard(chain, act);
}

function choose(id) {
  pick.chain = chains.find((c) => c.id === id);
  draw();
}

/** The last runs from this browser. The fastest of each kind is marked. */
function showRuns(area) {
  const runs = mine()
    .map((r) => ({ ...r, on: chains.find((c) => c.id === r.chain), kind: `${r.chain} ${r.act}` }))
    .filter((r) => r.on);
  if (!runs.length) return;
  const best = new Map();
  for (const r of runs) if (!(best.get(r.kind)?.ms <= r.ms)) best.set(r.kind, r);
  const row = (r) =>
    `<li><b>${r.on.name}</b><span>${actionOf(r.act).name}</span><span class="${best.get(r.kind) === r ? 'best' : ''}">${wait(r.ms)}</span><small>${ago(Date.now() - r.at)}</small>${r.hash ? `<a href="${txUrl(r.on, r.hash)}" target="_blank" rel="noopener">See it</a>` : ''}</li>`;
  area.innerHTML = `<section class="band edge split"><div><h2>Your runs</h2><p class="small">Saved in this browser only.</p><button id="forget" class="plain">Clear the list</button></div>
    <ol class="runs">${runs.slice(0, 6).map(row).join('')}</ol></section>`;
  $('#forget').onclick = () => {
    forget();
    area.innerHTML = '';
  };
}

export async function home(go) {
  recall();
  title();
  show(page());
  draw();
  showRuns($('#yours'));
  for (const b of app.querySelectorAll('[data-act]'))
    b.onclick = () => {
      pick.act = b.dataset.act;
      draw();
    };
  for (const b of app.querySelectorAll('[data-id]')) b.onclick = () => choose(Number(b.dataset.id));
  const starter = (start) => () => {
    sound.unlock();
    start(pick.chain, pick.act);
  };
  $('#go').onclick = starter((chain, act) => go.real(chain, act, 'free'));
  $('#wallet').onclick = starter((chain, act) => go.real(chain, act, 'wallet'));
  $('#sim').onclick = starter(go.sim);
  $('#top').onclick = toTop;
  showLeftovers($('#left'));
  freeRuns = await nextFreeRuns();
  if ($('#go')) showStart(pick.chain, pick.act);
}
