// Gets coins into the wallet of a run, from our faucet or from the player's own wallet, then starts the run.
import { addressOf, balance, isAddress, listen, quote, sleep } from '../../chains/engine.js';
import { bill, page, roundUp } from './fund-page.js';
import { failed, startRun } from './start-run.js';
import { askFaucet, drip } from '../run/free-run.js';
import { expected, testCost } from '../run/prices.js';
import { saveWallet, walletFor } from '../run/run-wallets.js';
import { costRows } from '../parts/cost-panel.js';
import { pickWallet } from '../parts/wallet-picker.js';
import { walletsFor } from '../wallets/index.js';
import { stage } from '../stage/stage.js';
import { coins } from '../lib/format.js';
import { toast } from '../lib/toast.js';
import { $, copy, said, screen, show, title } from '../lib/ui.js';
import { minutes } from '../lib/words.js';

const POLL_MS = 1500;
const TOP_UP_AFTER_MS = 12_000;
const SENDING = 'Sending you free test coins. This takes a few seconds';

/** Where the price can move while the coins travel, nine tenths of it will do. Never less than what the run asks for. */
const covers = (bal, q) => bal >= q.enough && bal >= (q.total * 9n) / 10n;

/** Why there is no free run right now, or nothing if there is one. */
function refusal(chain, faucet) {
  if (faucet.down) return 'Our faucet is not answering.';
  if (faucet.nextRunMs) return `Your next free run on ${chain.name} is in ${minutes(faucet.nextRunMs)}.`;
  return faucet.ready ? '' : `There are no free runs on ${chain.name} right now.`;
}

/** `how` is 'free' or 'wallet'. `why` says why the player is back here, when a run could not start. */
export async function fund(chain, act, how, go, why = '') {
  const retry = (reason) => fund(chain, act, how, go, reason);
  let wallet;
  try {
    wallet = walletFor(chain);
  } catch {
    return failed(chain, go, retry, 'A real run needs browser storage, to keep the key of its wallet.');
  }
  const address = addressOf(chain, wallet.key);
  const update = (change) => saveWallet(Object.assign(wallet, change));
  update({ how });
  listen(chain);
  const me = show(page(chain, wallet, address, how));
  const open = () => me === screen;
  let status = 'Checking the price';
  const say = (text) => {
    status = text;
    if (open()) $('#state').textContent = text;
  };
  const err = (text) => {
    if (open()) $('.err').textContent = text;
  };
  const copies = (text) => async (e) => said(e.target, (await copy(text)) ? 'Copied' : 'Could not copy');
  stage.scene('wait');
  title(how === 'free' ? 'Getting test coins' : 'Pay with your wallet');
  err(why);
  $('#back').onclick = go.home;
  $('#sim').onclick = () => go.sim(chain, act);
  $('#key').onclick = copies(wallet.key);
  $('[data-copy]').onclick = copies(address);
  $('#to').oninput = (e) => {
    const text = e.target.value.trim();
    const valid = isAddress(chain, text);
    update({ to: valid ? text : '' });
    err(text && !valid ? 'That is not a valid address.' : '');
  };

  let q;
  let faucet;
  let wallets;
  let held;
  try {
    [q, held, wallets, faucet] = await Promise.all([
      quote(chain, address, act),
      balance(chain, address),
      walletsFor(chain),
      how === 'free' ? askFaucet(chain, act) : null,
    ]);
  } catch {
    if (open()) failed(chain, go, retry, `${chain.name} did not answer.`);
    return;
  }
  if (!open()) return;
  $('#bill').innerHTML = bill(chain, act, q);
  $('#cost dl').innerHTML = costRows(testCost(chain, act, q, roundUp(q.total)), expected(chain, act), {
    sum: 'Expected cost',
    back: 'Comes back',
  });

  const button = $('#pay');
  const choose = () => pickWallet(chain, wallets, payFrom);
  /** Turns the wallet button into the next step for one click. */
  const click = (name) =>
    new Promise((clicked) => {
      say('One more click');
      button.textContent = name;
      button.disabled = false;
      button.onclick = () => {
        button.disabled = true;
        clicked();
      };
    });

  async function payFrom(from) {
    err('');
    button.disabled = true;
    say(`Open ${from.name} and approve`);
    try {
      const hash = await from.pay(chain, address, roundUp(q.total), {
        say,
        open,
        click,
        onAccount(payer) {
          update({ to: payer, how: 'wallet' }); // the unused coins go back there
          if (open()) $('#to').value = payer;
        },
      });
      toast(chain, hash, 'Payment sent');
      say('Payment sent. Waiting for the chain');
    } catch (e) {
      if (!open()) return;
      offerWallets();
      askToPay();
      err(e.message);
      if (e.needsCoins) $('#claim').hidden = false;
    }
  }
  const askToPay = () =>
    say(`This run costs up to ${coins(roundUp(q.total), chain)}. Unused coins come back.`);
  function offerWallets() {
    Object.assign(button, {
      hidden: false,
      disabled: false,
      textContent: 'Pay with wallet',
      onclick: choose,
    });
    if (!wallets.length) $('#claim').hidden = false;
  }

  const free = $('#free');
  async function getFree() {
    free.hidden = true;
    say(SENDING);
    err('');
    if (!wallet.to) update({ to: faucet.address });
    try {
      toast(chain, await drip(chain, address, act), 'Test coins sent');
      // Still here after a while means the price went up, so another payment is allowed.
      setTimeout(() => {
        free.textContent = 'Top up';
        free.hidden = false;
      }, TOP_UP_AFTER_MS);
    } catch (e) {
      if (!open()) return;
      free.hidden = false;
      say('The test coins were not sent.');
      err(e.message);
      offerWallets();
    }
  }
  free.onclick = getFree;

  if (covers(held, q)) say('Your coins are here');
  else if (how === 'free' && !refusal(chain, faucet)) await getFree();
  else {
    if (how === 'free') {
      $('h1').textContent = 'No free run right now';
      say(refusal(chain, faucet));
      $('#sim').hidden = false;
    } else askToPay();
    offerWallets();
  }

  for (let i = 1; open(); i++) {
    try {
      if (i % 4 === 0) q = await quote(chain, address, act).catch(() => q);
      const bal = await balance(chain, address);
      if (!open()) return;
      if (covers(bal, q)) return startRun(chain, wallet, act, go, retry);
      if (bal > held) say(`Received ${coins(bal, chain)} of ${coins(roundUp(q.total), chain)}`);
      else $('#state').textContent = status;
      held = bal;
    } catch {
      if (open()) $('#state').textContent = `${chain.name} is not answering. Trying again`;
    }
    await sleep(POLL_MS);
  }
}
