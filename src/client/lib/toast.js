// Every transaction shows up here for a few seconds. Click one to see it on the chain.
import { short } from './format.js';
import { esc } from './words.js';
import { txUrl } from '../../chains/list.js';

const box = document.getElementById('toasts');
export const clearToasts = () => box.replaceChildren();
export function toast(chain, hash, title, ms = 5000) {
  // With the mouse on or near them nothing moves, so a toast can be clicked even while a fast chain keeps confirming.
  if (!hash || box.matches(':hover')) return;
  const a = document.createElement('a');
  a.href = txUrl(chain, hash);
  a.target = '_blank';
  a.rel = 'noopener';
  a.innerHTML = `<b>${esc(title)}</b><u>${short(hash)}</u>`;
  box.prepend(a);
  while (box.children.length > 3) box.lastChild.remove();
  const end = () =>
    box.matches(':hover') || a === document.activeElement ? setTimeout(end, 1000) : a.remove();
  setTimeout(end, ms);
}
