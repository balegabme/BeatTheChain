// Every run has a wallet of its own. Its key stays in this browser until the money is back with the player.
import { generatePrivateKey } from 'viem/accounts';
import { settle } from '../../chains/engine.js';

const KEY = 'btc-run-wallets';
const returning = new Set(); // keys of wallets that are being emptied right now

// Unlike other settings, a key that cannot be saved must stop the run, so these two may throw.
const load = () => JSON.parse(localStorage.getItem(KEY) || '[]');
export const saveWallet = (wallet) =>
  localStorage.setItem(KEY, JSON.stringify([...load().filter((w) => w.key !== wallet.key), wallet]));

/** Wallets that may still hold coins. */
export function unfinished() {
  try {
    return load().filter((w) => !w.done && !returning.has(w.key));
  } catch {
    return [];
  }
}

/** The wallet of an earlier run that never started, or a new one. */
export function walletFor(chain) {
  const wallet = unfinished().find((w) => w.chainId === chain.id) ?? {
    key: generatePrivateKey(),
    chainId: chain.id,
    to: '',
  };
  saveWallet(wallet);
  return wallet;
}

/** Sends what is left back to where it came from. No new run can use the wallet meanwhile. */
export async function giveBack(chain, wallet, payFee = false) {
  returning.add(wallet.key);
  try {
    const result = await settle(chain, wallet.key, wallet.to, payFee);
    saveWallet({ ...wallet, done: true });
    return result;
  } finally {
    returning.delete(wallet.key);
  }
}
