// The markup of the funding screen.
import { actionOf } from '../../chains/actions.js';
import { usualWallet } from '../wallets/index.js';
import { coins, label } from '../lib/format.js';
import { esc } from '../lib/words.js';

/** Rounds up to three digits, so the amount is easy to type. */
export const roundUp = (units) => {
  const p = 10n ** BigInt(Math.max(0, units.toString().length - 3));
  return ((units + p - 1n) / p) * p;
};

export const page = (chain, wallet, address, how) => `<div class="screen fund">
  <div class="hero"><div><h1>${how === 'free' ? 'Getting test coins' : 'Pay with your wallet'}</h1><p id="state" class="lead" role="status">Checking the price</p></div>
    <div class="aside"><aside class="cost" id="cost" aria-label="Cost of this run"><dl></dl></aside>
    <div class="row"><button class="main" id="free" hidden>Try again</button><span id="wallets" class="row"></span><button id="sim" hidden>Simulate instead</button><button id="back">Back</button></div></div></div>
  <p class="err" role="alert"></p>
  <div class="lane"></div>
  <div id="claim" hidden><p id="missing"></p>
    <p>You can also send test coins by hand to this address:</p>
    <p><code>${address}</code></p><button data-copy>Copy address</button>
    <p class="small"><a href="${chain.claim}" target="_blank" rel="noopener">Get ${esc(label(chain))} coins</a>${chain.claimNote ? ` ${chain.claimNote}` : ''}</p></div>
  <details><summary>Limits, refund address and key</summary><div id="bill"></div>
    <label for="to">Refund address (optional)</label><input id="to" autocomplete="off" spellcheck="false" value="${esc(wallet.to)}">
    <p>This run has its own wallet, <code>${address}</code>. Its key is saved only in this browser.</p><button id="key">Copy key</button>
  </details></div>`;

export function bill(chain, act, q) {
  const enoughFor =
    act === 'hits'
      ? `enough for ${q.n} full ledgers`
      : `up to ${q.n} ${actionOf(act).many}${act === 'send' ? '' : ' and one setup'}`;
  const rows = [
    [`Network cost, ${enoughFor}`, roundUp(q.network)],
    ['Platform fee', q.fee],
    ['To pay', roundUp(q.total)],
  ];
  return `<table class="bill">${rows.map(([name, units]) => `<tr><td>${name}</td><td>${coins(units, chain)}</td></tr>`).join('')}</table>`;
}

export const noWallet = (chain) =>
  `We found no wallet for ${chain.name} in this browser. ${usualWallet(chain)} is one that works with it.`;
