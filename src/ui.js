// Small helpers and building blocks that all screens share.
import { formatUnits } from 'viem';
import { CHAINS, txUrl } from './chains.js';
import { esc } from './words.js';

export { esc, some, wait } from './words.js';

export const app = document.getElementById('app');
export const $ = (s) => app.querySelector(s);
export const coins = (units, c) => {
  const n = Number(formatUnits(units, c.decimals ?? 18));
  const a = Math.abs(n);
  return `${n < 0 ? '-' : ''}${a === 0 ? '0' : a >= 0.001 ? a.toFixed(4) : a.toFixed(18).replace(/^(0\.0*\d{3}).*/, '$1')} ${c.symbol}`;
};
/** The same amount in dollars, for prices from the server. */
export const usd = (units, p) => {
  const n = Number(formatUnits(units, p.decimals)) * p.usd;
  const a = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  return a === 0 || a >= 1
    ? `${sign}$${a.toFixed(2)}`
    : a >= 0.0001
      ? `${sign}$${a.toFixed(4).replace(/0{1,2}$/, '')}`
      : 'under $0.0001';
};
export const touch = matchMedia('(hover:none)').matches;
export const HOW = touch ? 'Tap anywhere' : 'Hit any key';
export const label = (c) => `${c.name} ${c.net}`;

// What the server told us, and which screen is open. Other files read these, and change them only through the functions below.
export let chains = CHAINS;
export let board = [];
export let screen = 0;
export const setChains = (list) => {
  chains = list;
};
export const setBoard = (list) => {
  board = list;
};
export const show = (html) => {
  screen++;
  app.innerHTML = html;
  scrollTo(0, 0);
  return screen;
};
export const stats = (id, act) =>
  board.find((b) => b.chainId === id)?.actions[act] ?? { runs: 0, medianMs: null, all: [] };
export const short = (h) => `${h.slice(0, 6)}…${h.slice(-4)}`;

// Every transaction shows up here for a few seconds. Click one to see it on the chain.
const box = document.getElementById('toasts');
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
/** Copies text, also on plain http pages, where the browser has no clipboard for us. Returns whether it worked. */
export async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* the old way */
  }
  const t = document.createElement('textarea');
  t.value = text;
  t.style.cssText = 'position:fixed;opacity:0';
  document.body.append(t);
  t.select();
  const ok = document.execCommand('copy');
  t.remove();
  return ok;
}
/** Shows on the button itself that something worked, then puts its name back. */
export function said(button, text) {
  const was = (button.dataset.name ??= button.textContent);
  // A shorter text must not move the other buttons.
  button.style.minWidth ||= `${button.getBoundingClientRect().width}px`;
  button.textContent = text;
  clearTimeout(button.timer);
  button.timer = setTimeout(() => {
    button.textContent = was;
    button.style.minWidth = '';
  }, 1800);
}
export const title = (text) => {
  document.title = text ? `${text} | Beat the chain` : 'Beat the chain';
};
export const link = (chain, hash, text) =>
  hash ? ` <a href="${txUrl(chain, hash)}" target="_blank" rel="noopener">${text}</a>` : '';
