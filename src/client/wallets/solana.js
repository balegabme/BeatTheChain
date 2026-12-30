// Solana wallets. They register through the Wallet Standard. The wallet only signs, and we send to devnet, so it does
// not matter which network the wallet is set to.
import { getWallets } from '@wallet-standard/app';
import { broadcast, draft } from '../../chains/engine.js';
import { b64 } from '../../chains/util.js';
import { needCoins } from './need-coins.js';

const NETWORK = 'solana:devnet';
const CONNECT = 'standard:connect';
const SIGN = 'solana:signTransaction';

const payWith =
  ({ features }) =>
  async (chain, to, value, { onAccount }) => {
    const { accounts } = await features[CONNECT].connect();
    const account = accounts[0];
    if (!account) throw new Error('The wallet shared no account.');
    await needCoins(chain, account.address, value);
    const transaction = await draft(chain, account.address, to, value);
    onAccount(account.address);
    const [{ signedTransaction }] = await features[SIGN].signTransaction({
      account,
      transaction,
      chain: NETWORK,
    });
    return broadcast(chain, b64(signedTransaction));
  };

export const find = () =>
  getWallets()
    .get()
    .filter(({ features }) => features[CONNECT] && features[SIGN])
    .map((w) => ({ name: w.name, icon: w.icon, pay: payWith(w) }));
