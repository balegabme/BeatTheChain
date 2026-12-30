// Small helpers and building blocks that all screens share.
import { txUrl } from '../../chains/list.js';

export const app = document.getElementById('app');
export const $ = (s) => app.querySelector(s);
export const touch = matchMedia('(hover:none)').matches;
export const HOW = touch ? 'Tap anywhere' : 'Hit any key';
export let screen = 0;
export const show = (html) => {
  screen++;
  app.innerHTML = html;
  scrollTo(0, 0);
  // A screen reader continues at the new headline. The first screen keeps the browser's own start.
  if (screen > 1)
    queueMicrotask(() => {
      const h1 = $('h1');
      if (!h1) return;
      h1.tabIndex = -1;
      h1.focus({ preventScroll: true });
    });
  return screen;
};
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
