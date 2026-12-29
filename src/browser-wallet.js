// Pays for a run with the wallet extension of the browser. EVM chains only.
import { toHex } from 'viem';
import { label } from './ui.js';

const REJECTED = 4001; // EIP-1193: the user said no

export const hasBrowserWallet = (chain) => !chain.svm && !chain.xlm && !!window.ethereum;

async function switchTo(wallet, chain) {
  const chainId = toHex(chain.id);
  const change = () => wallet.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] });
  try {
    await change();
  } catch (e) {
    if (e.code === REJECTED) throw e;
    // Most wallets do not know our test networks yet.
    const nativeCurrency = { name: chain.symbol, symbol: chain.symbol, decimals: 18 };
    await wallet.request({
      method: 'wallet_addEthereumChain',
      params: [{ chainId, chainName: label(chain), rpcUrls: [chain.rpc], nativeCurrency }],
    });
    await change();
  }
}

/** Asks the wallet to send `value` to `to`. `onAccount` gets the paying address before the payment. */
export async function payFromBrowser(chain, to, value, onAccount) {
  const wallet = window.ethereum;
  try {
    const [from] = await wallet.request({ method: 'eth_requestAccounts' });
    await switchTo(wallet, chain);
    onAccount(from);
    await wallet.request({ method: 'eth_sendTransaction', params: [{ from, to, value: toHex(value) }] });
  } catch (e) {
    throw new Error(
      e.code === REJECTED ? 'You cancelled in your wallet.' : e.message || 'The wallet refused.',
    );
  }
}
