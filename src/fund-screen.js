// A real run up to its start: make a wallet, get coins into it, sign the transactions, then hand over to the race.
import { actionOf } from './actions.js';
import { hasBrowserWallet, payFromBrowser } from './browser-wallet.js';
import {
  addressOf,
  balance,
  chase,
  isAddress,
  listen,
  prepare,
  quote,
  race,
  release,
  sleep,
  startOf,
} from './engine.js';
import { play } from './race-screen.js';
import { finish } from './result-screen.js';
import { saveWallet, walletFor } from './run-wallets.js';
import { rhythm, usual } from './speed.js';
import { stage } from './stage.js';
import { $, coins, copy, esc, label, said, screen, show, title, toast } from './ui.js';

const POLL_MS = 1500;
const TOP_UP_AFTER_MS = 12_000;
const PAYING = 'Sending you free test coins. This takes a few seconds';

/** Rounds up to three digits, so the amount is easy to type. */
const roundUp = (units) => {
  const p = 10n ** BigInt(Math.max(0, units.toString().length - 3));
  return ((units + p - 1n) / p) * p;
};
/** Where the price can move while the coins travel, nine tenths of it will do. Never less than what run() asks for. */
const covers = (bal, q) => bal >= q.enough && bal >= (q.total * 9n) / 10n;

const askFaucet = (chain, act) =>
  fetch(`/api/faucet?chain=${chain.id}&action=${act}`)
    .then((r) => r.json())
    .catch(() => ({ ready: false, down: true }));

async function drip(chain, address, act) {
  const r = await fetch('/api/faucet', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chainId: chain.id, address, action: act }),
  });
  const { error, hash } = await r.json();
  if (error) throw new Error(error);
  return hash;
}

const faucetNote = (chain) =>
  chain.ownFaucet === false
    ? `${chain.name} gives out its own test coins.`
    : chain.bare
      ? `We have no ${chain.name} test coins yet.`
      : `Our ${chain.name} faucet is empty.`;

const page = (chain, wallet, address) => `<div class="screen fund">
  <div class="hero"><div><h1>Getting test coins</h1><p id="state" class="lead" role="status">Checking the price</p></div>
    <div class="row"><button class="main" id="free" hidden>Get free test ${chain.symbol}</button>${hasBrowserWallet(chain) ? '<button id="pay" disabled>Pay with my wallet</button>' : ''}<button id="back">Back</button></div></div>
  <p class="err" role="alert"></p>
  <div class="lane"></div>
  <div id="claim" hidden>
    <p>${faucetNote(chain)} <a href="${chain.claim}" target="_blank" rel="noopener">Claim some</a> and send them here:${chain.claimNote ? ` <small>${chain.claimNote}</small>` : ''}</p>
    <p><code>${address}</code></p><button data-copy>Copy address</button></div>
  <details><summary>Cost and other ways to pay</summary><div id="bill"></div>
    <p>To pay by hand, send the amount on ${label(chain)} to <code>${address}</code></p>
    <label for="to">Refund address (optional)</label><input id="to" autocomplete="off" spellcheck="false" value="${esc(wallet.to)}">
    <p>This run has its own wallet. Its key is saved only in this browser.</p><button id="key">Copy key</button>
  </details></div>`;

function bill(chain, act, q) {
  const enoughFor =
    act === 'hits'
      ? `enough for ${q.n} full ledgers`
      : `up to ${q.n} ${actionOf(act).many}${act === 'send' ? '' : ' and one setup'}`;
  const rows = [
    [`Network cost, ${enoughFor}`, roundUp(q.network)],
    ['Platform fee', q.fee],
    ['Minimum to fund', roundUp(q.total)],
  ];
  return `<table class="bill">${rows.map(([name, units]) => `<tr><td>${name}</td><td>${coins(units, chain)}</td></tr>`).join('')}</table>`;
}

/** `why` says why the player is back here, when a run could not start. */
export async function fund(chain, act, go, why = '') {
  let wallet;
  try {
    wallet = walletFor(chain);
  } catch {
    return failed(chain, act, go, 'A real run needs browser storage, to keep the key of its wallet.');
  }
  const address = addressOf(chain, wallet.key);
  const refundTo = (to) => {
    wallet.to = to;
    saveWallet(wallet);
  };
  listen(chain);
  const me = show(page(chain, wallet, address));
  const open = () => me === screen;
  const say = (text) => {
    if (open()) $('#state').textContent = text;
  };
  const err = (text) => {
    if (open()) $('.err').textContent = text;
  };
  const copies = (text) => async (e) => said(e.target, (await copy(text)) ? 'Copied' : 'Could not copy');
  stage.scene('wait');
  title('Getting test coins');
  err(why);
  $('#back').onclick = go.home;
  $('#key').onclick = copies(wallet.key);
  $('[data-copy]').onclick = copies(address);
  $('#to').oninput = (e) => {
    const text = e.target.value.trim();
    const valid = isAddress(chain, text);
    refundTo(valid ? text : '');
    err(text && !valid ? 'That is not a valid address.' : '');
  };

  let q;
  let faucet;
  try {
    [q, faucet] = await Promise.all([quote(chain, address, act), askFaucet(chain, act)]);
  } catch (e) {
    return err(`Could not read ${chain.name}: ${e.shortMessage ?? e.message}`);
  }
  if (!open()) return;
  $('#bill').innerHTML = bill(chain, act, q);

  const free = $('#free');
  /** Shown when the page cannot pay by itself or the payment failed. */
  const again = (name) => {
    free.disabled = free.hidden = false;
    free.textContent = name;
  };
  const offer = () => {
    $('#claim').hidden = faucet.ready || !!faucet.down;
  };
  free.onclick = async () => {
    const name = free.textContent;
    free.disabled = free.hidden = true;
    say(PAYING);
    err('');
    if (!wallet.to) refundTo(faucet.address);
    try {
      toast(chain, await drip(chain, address, act), 'Test coins sent');
      // Still here after a while means the price went up, so another payment is allowed.
      setTimeout(() => again('Top up'), TOP_UP_AFTER_MS);
    } catch (e) {
      again(name);
      err(e.message);
    }
  };
  /** With free coins there is nothing to decide, so the page presses the button itself. */
  const payIfEmpty = async () => {
    if (!faucet.ready) return;
    const bal = await balance(chain, address).catch(() => null);
    if (!open()) return;
    if (bal === null) again(`Get free test ${chain.symbol}`);
    else if (!covers(bal, q)) free.click();
  };
  const pay = $('#pay');
  if (pay) {
    pay.disabled = false;
    pay.onclick = () => {
      err('');
      payFromBrowser(chain, address, roundUp(q.total), (from) => {
        refundTo(from);
        if (open()) $('#to').value = from;
      }).catch((e) => err(e.message));
    };
  }
  offer();
  await payIfEmpty();

  for (let i = 1; open(); i++) {
    try {
      if (i % 4 === 0) q = await quote(chain, address, act).catch(() => q);
      const bal = await balance(chain, address);
      if (faucet.down && i % 3 === 0) {
        faucet = await askFaucet(chain, act);
        if (!open()) return;
        offer();
        await payIfEmpty();
      }
      if (!open()) return;
      if (covers(bal, q)) return run(chain, wallet, act, go);
      if (bal > 0n) say(`Received ${coins(bal, chain)} of ${coins(roundUp(q.total), chain)}`);
      else if (faucet.ready) say(PAYING);
      else say(faucet.down ? 'The faucet is not answering. Trying again' : 'Waiting for coins');
    } catch {
      say(`${chain.name} is not answering. Trying again`);
    }
    await sleep(POLL_MS);
  }
}

async function run(chain, wallet, act, go) {
  const me = screen;
  const packs = act === 'hits';
  let txs;
  let funded;
  $('#state').textContent = packs ? 'Listening for the next ledger' : 'Signing';
  try {
    const address = addressOf(chain, wallet.key);
    let q;
    [q, funded] = await Promise.all([quote(chain, address, act), balance(chain, address)]);
    if (me !== screen) return;
    if (funded < q.enough)
      return fund(chain, act, go, 'The price just went up. This run needs a few more coins.');
    txs = await prepare(chain, wallet.key, q, act);
  } catch (e) {
    if (me === screen) failed(chain, act, go, e.message);
    return;
  }
  if (me !== screen) return release(txs);
  try {
    const runner = (on, hits) => (packs ? chase(chain, txs, hits, on) : race(chain, txs, on));
    const out = await play(chain, runner, act, {
      expect: usual(chain, act),
      interval: rhythm(chain, act),
      startAt: packs && ((t) => startOf(txs.mode, t)),
    });
    await finish(chain, { ...out, setup: txs.mode.setup, funded }, wallet, act, go);
  } catch (e) {
    release(txs);
    failed(chain, act, go, e.message);
  }
}

function failed(chain, act, go, reason) {
  const offline = /failed to fetch|network|load failed/i.test(reason);
  show(`<div class="screen"><h1>That did not work</h1>
    <p class="lead">${offline ? `The ${esc(chain.name)} server did not answer.` : esc(reason)}</p>
    <div class="row"><button class="main" id="again">Try again</button><button id="back">Back</button></div></div>`);
  $('#again').onclick = () => fund(chain, act, go);
  $('#back').onclick = go.home;
  stage.scene('wait');
}
