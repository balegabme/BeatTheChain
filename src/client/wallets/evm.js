// EVM wallets. They announce themselves (EIP-6963), and older ones only set window.ethereum.
import { toHex } from 'viem';
import { label } from '../lib/format.js';

export const USUAL = 'MetaMask';
const REJECTED = 4001; // EIP-1193: the user said no
const announced = new Map(); // id -> { info, provider }

globalThis.addEventListener?.('eip6963:announceProvider', ({ detail }) => {
  if (detail?.info?.uuid && detail.provider) announced.set(detail.info.uuid, detail);
});

async function switchTo(provider, chain) {
  const chainId = toHex(chain.id);
  const change = () => provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] });
  try {
    await change();
  } catch (e) {
    if (e.code === REJECTED) throw e;
    // Most wallets do not know our test networks yet.
    const nativeCurrency = { name: chain.symbol, symbol: chain.symbol, decimals: 18 };
    await provider.request({
      method: 'wallet_addEthereumChain',
      params: [{ chainId, chainName: label(chain), rpcUrls: [chain.rpc], nativeCurrency }],
    });
    await change();
  }
}

const payWith = (provider) => async (chain, to, value, onAccount) => {
  try {
    const [from] = await provider.request({ method: 'eth_requestAccounts' });
    await switchTo(provider, chain);
    onAccount(from);
    return await provider.request({
      method: 'eth_sendTransaction',
      params: [{ from, to, value: toHex(value) }],
    });
  } catch (e) {
    throw new Error(
      e.code === REJECTED ? 'You cancelled in your wallet.' : e.message || 'The wallet refused.',
    );
  }
};

export async function find() {
  dispatchEvent(new Event('eip6963:requestProvider')); // wallets answer before this returns
  const list = [...announced.values()].map(({ info, provider }) => ({
    name: info.name,
    pay: payWith(provider),
  }));
  if (!list.length && window.ethereum) list.push({ name: 'Browser wallet', pay: payWith(window.ethereum) });
  return list;
}
