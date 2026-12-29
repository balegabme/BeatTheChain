// Makes the Stellar account that takes the hits and issues GOLD, and opens an XLM/GOLD pool.
import { address, balance, childKey, friendbot } from '../../src/chains/stellar/account.js';
import { submit } from '../../src/chains/stellar/transaction.js';
import * as x from '../../src/chains/stellar/xdr.js';
import { save } from './save.js';

export async function deployStellar(chain, key) {
  const me = address(key);
  const arenaKey = childKey(key, 'arena');
  const issuer = address(arenaKey);
  for (const a of [me, issuer]) if (!(await balance(chain, a))) await friendbot(chain, a);
  const gold = { code: 'GOLD', issuer };
  const coins = 10_000_000n;
  const amount = 4000n * coins;
  const hash = await submit(
    chain,
    [key, arenaKey],
    [
      x.trust(gold, 100n * amount)(),
      x.trustPool(gold, 100n * amount)(),
      x.payment(me, amount, gold)(issuer),
      x.deposit(gold, amount, amount)(),
    ],
  );
  save({ XLM: { arena: issuer } });
  return `account ${issuer}, pool opened in ${hash}`;
}
