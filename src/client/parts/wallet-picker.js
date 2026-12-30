// The list of wallets the player can pay with.
import { walletsToGet } from '../wallets/index.js';
import { $ } from '../lib/ui.js';
import { esc } from '../lib/words.js';

const image = ({ icon, name }) =>
  icon?.startsWith('data:image/')
    ? `<img src="${esc(icon)}" alt="" width="36" height="36">`
    : `<i aria-hidden="true">${esc(name[0])}</i>`;

const choice = (wallet, i) =>
  `<li><button data-wallet="${i}">${image(wallet)}<b>${esc(wallet.name)}</b><span>${wallet.website ? 'Opens a window' : 'Installed'}</span></button></li>`;

const offer = (wallet) =>
  `<li><a href="${wallet.url}" target="_blank" rel="noopener">${image(wallet)}<b>${wallet.name}</b><span>Get it</span></a></li>`;

/** Calls `onPick` with the chosen wallet, still inside the click, so that the wallet may open a window. */
export function pickWallet(chain, wallets, onPick) {
  const names = new Set(wallets.map((w) => w.name));
  const missing = walletsToGet(chain).filter((w) => !names.has(w.name));
  const box = document.createElement('dialog');
  box.className = 'wallet picker';
  box.setAttribute('aria-labelledby', 'picker-name');
  box.innerHTML = `<header><b id="picker-name">Choose a wallet</b><span>${esc(chain.name)}</span></header>
    <ul>${wallets.map(choice).join('')}${missing.map(offer).join('')}</ul>
    <div class="row"><button data-close>Close</button></div>`;
  $('.screen').append(box);
  box.onclose = () => box.remove();
  box.onclick = ({ target }) => {
    if (target === box || target.closest('[data-close]')) return box.close();
    const button = target.closest('[data-wallet]');
    if (!button) return;
    box.close();
    onPick(wallets[button.dataset.wallet]);
  };
  box.showModal();
}
