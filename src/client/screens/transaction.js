// Our own transaction page, for chains without a dependable explorer.
import { explorerUrl } from '../../chains/list.js';
import { describe, sleep } from '../../chains/engine.js';
import { coins, label } from '../lib/format.js';
import { app, screen, show } from '../lib/ui.js';
import { esc } from '../lib/words.js';

const TRIES = 5;

export async function txPage(chain, hash) {
  const me = show(
    '<div class="screen"><h1>Transaction</h1><p class="lead" role="status">Asking the chain</p></div>',
  );
  let tx = null;
  for (let i = 0; i < TRIES && !tx; i++) {
    if (i) await sleep(1500);
    tx = await describe(chain, hash).catch(() => null);
  }
  if (me !== screen) return;
  const site = explorerUrl(chain, hash);
  const elsewhere = site
    ? `<p><a href="${site}" target="_blank" rel="noopener">Open in the ${chain.name} explorer</a></p>`
    : '';
  if (!tx) {
    app.innerHTML = `<div class="screen"><h1>Transaction not found</h1><p class="lead">${label(chain)} does not know this transaction, or its server is not answering.</p>${elsewhere}</div>`;
    return;
  }
  const rows = [
    ['Result', tx.ok ? 'Confirmed' : 'Failed'],
    ['Block', tx.block],
    ['Time', tx.at ? new Date(tx.at).toLocaleString('en-GB') : 'Unknown'],
    ['Hash', `<code>${esc(hash)}</code>`],
    ['From', `<code>${esc(tx.from)}</code>`],
    ['To', `<code>${esc(tx.to ?? 'New contract')}</code>`],
    ['Coins sent', coins(tx.value, chain)],
    ['Gas used', tx.gas.toLocaleString('en-GB')],
  ];
  app.innerHTML = `<div class="screen page"><h1>${esc(tx.what)}</h1>
    <table class="bill tx">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>
    ${elsewhere}<details><summary>Raw data</summary><pre>${esc(JSON.stringify(tx.raw, null, 2))}</pre></details></div>`;
}
