// Links to the public faucets, where anyone can claim test coins. They open in a new tab.
import { label } from '../lib/format.js';
import { esc } from '../lib/words.js';

const ARROW =
  '<svg class="out" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.5h7.5V9M10.5 1.5l-9 9"/></svg>';

const link = (chain, name, body) =>
  `<a class="${name}" href="${chain.claim}" target="_blank" rel="noopener">${body}${ARROW}<i class="sr"> opens a new tab</i></a>`;

/** One line, for next to a button. */
export const faucetLink = (chain) => link(chain, 'get', `Get test ${esc(chain.symbol)}`);

/** A list entry that says where the coins come from. */
export const faucetTile = (chain) =>
  link(
    chain,
    'tap',
    `<b>${esc(label(chain))}</b><span>${esc(chain.symbol)}</span><small>${esc(chain.claimNote ?? new URL(chain.claim).hostname.replace('www.', ''))}</small>`,
  );
