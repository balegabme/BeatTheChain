// Solana wallets. They register through the Wallet Standard events. The wallet only signs, and we send to devnet,
// so it does not matter which network the wallet is set to.
import { broadcast, draft } from '../../chains/engine.js';
import { b64 } from '../../chains/util.js';
import { needCoins } from './need-coins.js';

export const GET = [
  { name: 'Phantom', url: 'https://phantom.com/download' },
  { name: 'Solflare', url: 'https://solflare.com/download' },
];
const NETWORK = 'solana:devnet';
const CONNECT = 'standard:connect';
const SIGN = 'solana:signTransaction';
const registered = new Set();

const api = {
  register: (...wallets) => {
    for (const w of wallets) registered.add(w);
    return () => wallets.forEach((w) => registered.delete(w));
  },
};
globalThis.addEventListener?.('wallet-standard:register-wallet', ({ detail }) => detail?.(api));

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

export async function find() {
  dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: api }));
  return [...registered]
    .filter(({ features }) => features[CONNECT] && features[SIGN])
    .map((w) => ({ name: w.name, icon: w.icon, pay: payWith(w) }));
}
