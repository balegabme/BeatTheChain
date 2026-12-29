// Wallets only say "insufficient funds", or nothing at all. This says what is missing before they are asked.
import { balance } from '../../chains/engine.js';
import { coins, label } from '../lib/format.js';

/** Throws if the account cannot pay `value`. The page then shows where to get test coins. */
export async function needCoins(chain, from, value) {
  const held = await balance(chain, from);
  if (held >= value) return;
  const error = new Error(
    `Your account has ${coins(held, chain)} on ${label(chain)}, and this run needs ${coins(value, chain)}.`,
  );
  throw Object.assign(error, { needsCoins: true });
}
