// The simulated paid run: a checkout with real prices, a demo wallet and a receipt. It sends no transactions.
import { actionOf } from '../../chains/actions.js';
import { sleep } from '../../chains/engine.js';
import { play } from './race.js';
import { finish } from './result.js';
import { simulate, simulatePacked } from '../run/simulate.js';
import { sound } from '../sound/sound.js';
import { stepOf, usual } from '../run/speed.js';
import { stage } from '../stage/stage.js';
import { coins, usd } from '../lib/format.js';
import { $, screen, show, title } from '../lib/ui.js';
import { esc, wait } from '../lib/words.js';

const POCKET_USD = 25;
/** What the demo wallet holds on each chain, until the page is reloaded. */
const pocket = new Map();

/** Prices of a run on the main network. Amounts are in the smallest unit of the coin. */
async function readPrices(chain, act) {
  const r = await fetch(`/api/price?chain=${chain.id}&action=${act}`);
  const prices = await r.json();
  if (!r.ok) throw new Error(prices.error);
  for (const k of ['each', 'transfer', 'held', 'network', 'fee', 'total']) prices[k] = BigInt(prices[k]);
  return prices;
}
function fillPocket(chain, { usd: rate, decimals, total }) {
  if ((pocket.get(chain.id) ?? 0n) >= total * 2n) return;
  const filled = (BigInt(Math.round((POCKET_USD / rate) * 1e6)) * 10n ** BigInt(decimals)) / 1_000_000n;
  pocket.set(chain.id, filled + total * 2n);
}
/** Where the money of a finished run went, had these transactions been real. */
export function settleUp({ each, total, fee, transfer }, count) {
  const used = BigInt(count) * each;
  const back = total - used - fee - transfer;
  return { used, back, cost: total - back };
}

const row = (name, value, kind = '') => `<tr class="${kind}"><td>${name}</td><td>${value}</td></tr>`;
const both = (units, prices) => `${coins(units, prices)}<small>${usd(units, prices)}</small>`;

const page = (
  chain,
  action,
  packs,
) => `<div class="screen checkout"><h1>Pay for a run</h1><p class="lead"><b>This is a simulation.</b> The prices are real, but nothing is charged or sent.</p>
  <div class="desk"><section class="slip" aria-label="Your order"><header><b>${chain.name}</b><span>${action.name}, 10 seconds</span></header>
    <div id="order"><p class="small">Reading the gas price on ${chain.name}</p></div>
    <div class="row"><button class="main" id="pay" disabled>Pay</button><button id="back">Back</button></div><p class="err" role="alert"></p></section>
  <ol class="steps"><li id="s1"><b>You pay</b><span>The coins go to a wallet made for this run.</span></li>
    <li id="s2"><b>The chain confirms it</b><span id="paid" role="status">Usually ${wait(usual(chain, 'send'))} on ${chain.name}.</span><span class="route" aria-hidden="true"><i></i><u></u></span></li>
    <li id="s3"><b>The run starts</b><span>${packs ? 'Payments for 10 seconds, packed into blocks.' : `One ${action.one} after another for 10 seconds.`}</span></li>
    <li id="s4"><b>The rest comes back</b><span>With a receipt for what the run used.</span></li></ol></div></div>`;

const order = (prices, action) => `<table class="bill">
  ${row(`Network cost<small>Enough for ${prices.units} ${action.many} at the current main network price</small>`, both(prices.network, prices))}
  ${prices.held ? row('Account deposit<small>Comes back when the wallet closes</small>', both(prices.held, prices)) : ''}
  ${row('Platform fee<small>An example, not a final price</small>', both(prices.fee, prices))}
  ${row('To pay', both(prices.total, prices), 'sum')}</table>`;

const walletWindow = (chain, prices, balance) =>
  `<header><b id="wallet-name">Demo wallet</b><span>Simulated</span></header>
  <p>Beat the chain asks for</p><p class="big">${coins(prices.total, prices)}</p><p class="small">${usd(prices.total, prices)}</p>
  <table class="bill">${row('Network', esc(chain.name))}${row('To', 'The wallet of this run')}${row('Network fee', coins(prices.transfer, prices))}
    ${row('Balance now', coins(balance, prices))}${row('Balance after', coins(balance - prices.total - prices.transfer, prices))}</table>
  <div class="row"><button id="no">Reject</button><button class="main" id="yes">Approve</button></div>`;

/** Opens the demo wallet and resolves to whether the player approved. */
function askWallet(chain, prices) {
  return new Promise((answer) => {
    const box = document.createElement('dialog');
    box.className = 'wallet';
    box.setAttribute('aria-labelledby', 'wallet-name');
    box.innerHTML = walletWindow(chain, prices, pocket.get(chain.id));
    $('.checkout').append(box);
    const close = (approved) => {
      box.remove();
      answer(approved);
    };
    $('#yes').onclick = () => close(true);
    $('#no').onclick = () => close(false);
    box.oncancel = () => close(false); // the Escape key
    box.showModal();
    $('#yes').focus();
  });
}

function markStep(n) {
  [1, 2, 3, 4].forEach((i) => {
    const li = $(`#s${i}`);
    li.classList.toggle('on', i === n);
    li.classList.toggle('ok', i < n);
  });
}

/** Moves the payment along its line for `ms` and counts the time. */
async function payment(ms, open) {
  const start = performance.now();
  const dot = $('.route i');
  dot.style.transitionDuration = `${ms}ms`;
  void dot.offsetWidth; // makes the browser start the transition from here
  dot.classList.add('go');
  sound.sent(1);
  const tick = setInterval(() => {
    if (open()) $('#paid').textContent = `Waiting, ${((performance.now() - start) / 1000).toFixed(1)} s`;
  }, 100);
  await sleep(ms);
  clearInterval(tick);
  if (!open()) return;
  $('.route').classList.add('sealed');
  $('#paid').textContent = `Confirmed after ${wait(ms)}, simulated.`;
  sound.confirmed(1);
}

export async function checkout(chain, act, go) {
  const action = actionOf(act);
  const packs = act === 'hits';
  const me = show(page(chain, action, packs));
  const open = () => me === screen;
  const err = (text) => {
    $('.err').textContent = text;
  };
  const pay = $('#pay');
  stage.scene('wait');
  title('Pay for a run');
  markStep(1);
  $('#back').onclick = go.home;

  async function load() {
    err('');
    pay.disabled = true;
    try {
      const [prices, step] = await Promise.all([readPrices(chain, act), stepOf(chain, act)]);
      if (!open()) return;
      fillPocket(chain, prices);
      $('#order').innerHTML = order(prices, action);
      pay.textContent = `Pay ${usd(prices.total, prices)}`;
      pay.onclick = () => approve(prices, step);
    } catch {
      if (!open()) return;
      $('#order').innerHTML = '';
      err('The price could not be read.');
      pay.textContent = 'Try again';
      pay.onclick = load;
    }
    pay.disabled = false;
  }

  async function approve(prices, step) {
    sound.unlock();
    err('');
    pay.disabled = true;
    const approved = await askWallet(chain, prices);
    if (!open()) return;
    if (approved) {
      pocket.set(chain.id, pocket.get(chain.id) - prices.total - prices.transfer);
      return run(prices, step);
    }
    pay.disabled = false;
    pay.focus();
    err('You rejected the payment, so nothing happened.');
  }

  async function run(prices, step) {
    markStep(2);
    $('#s2').scrollIntoView({ block: 'nearest' });
    // Hidden and disabled, but still in its place, so the buttons do not move.
    $('#back').style.visibility = 'hidden';
    $('#back').disabled = true;
    pay.textContent = 'Paying';
    await payment(packs ? step * 0.7 : step, open);
    if (!open()) return;
    pay.textContent = 'Paid';
    await sleep(1000);
    if (!open()) return;
    markStep(3);
    await sleep(800);
    if (!open()) return;
    const runner = packs ? simulatePacked(step) : simulate(step);
    const out = await play(chain, runner, act, {
      expect: packs ? usual(chain, act) : step,
      interval: chain.beatMs ?? step,
      sim: prices,
    });
    const sums = settleUp(prices, out.landed);
    pocket.set(chain.id, pocket.get(chain.id) + sums.back);
    finish(chain, out, null, act, go, { prices, ...sums, left: pocket.get(chain.id) });
  }

  await load();
}
