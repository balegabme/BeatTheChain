// Coins that an interrupted run left behind, with a button on the start page to return them.
import { addressOf, balance } from '../../chains/engine.js';
import { giveBack, unfinished } from '../run/run-wallets.js';
import { coins } from '../lib/format.js';
import { chains } from '../lib/state.js';

function note(chain, wallet, units) {
  const el = document.createElement('div');
  el.className = 'note';
  el.innerHTML = `<p>${coins(units, chain)} left over on ${chain.name}</p><button>Return it</button><p class="err" role="alert"></p>`;
  const button = el.querySelector('button');
  button.onclick = async () => {
    button.disabled = true;
    button.textContent = 'Sending…';
    try {
      await giveBack(chain, wallet);
      el.innerHTML = '<p>Sent back.</p>';
    } catch (e) {
      button.disabled = false;
      button.textContent = 'Try again';
      el.querySelector('.err').textContent = e.message;
    }
  };
  return el;
}

export async function showLeftovers(area) {
  for (const wallet of unfinished()) {
    const chain = chains.find((c) => c.id === wallet.chainId);
    if (!chain || !wallet.to) continue;
    try {
      const units = await balance(chain, addressOf(chain, wallet.key));
      if (!area.isConnected) return;
      if (units > 0n) area.append(note(chain, wallet, units));
    } catch {
      /* the chain is not answering, and the wallet stays saved */
    }
  }
}
