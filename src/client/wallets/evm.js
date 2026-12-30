// EVM wallets. They announce themselves (EIP-6963), and older ones only set window.ethereum.
import { toHex } from 'viem';
import { sleep } from '../../chains/engine.js';
import { label } from '../lib/format.js';
import { needCoins } from './need-coins.js';

export const GET = [
  { name: 'MetaMask', url: 'https://metamask.io/download' },
  { name: 'Rabby', url: 'https://rabby.io' },
];
const REJECTED = 4001; // EIP-1193: the user said no
const BUSY = -32002; // an earlier question is still open in the wallet
const announced = new Map(); // id -> { info, provider }

globalThis.addEventListener?.('eip6963:announceProvider', ({ detail }) => {
  if (detail?.info?.uuid && detail.provider) announced.set(detail.info.uuid, detail);
});

/** Some wallets use the code for "the user said no" when they do not know a network. */
const rejected = (e) =>
  e.code === REJECTED && !/unrecogni|unknown|not (been )?added|addEthereum/i.test(e.message);
const final = (e) => rejected(e) || e.code === BUSY;

const details = (chain) => ({
  chainId: toHex(chain.id),
  chainName: label(chain),
  rpcUrls: [chain.rpc],
  blockExplorerUrls: [new URL(chain.explorer).origin], // optional in the standard, but some wallets insist
  nativeCurrency: { name: chain.symbol, symbol: chain.symbol, decimals: 18 },
});

/** Puts the wallet on the test network, and adds the network first where the wallet does not know it. */
async function useNetwork(ask, chain, say) {
  const name = label(chain);
  const there = async () => Number(await ask('eth_chainId')) === chain.id;
  const change = () => ask('wallet_switchEthereumChain', [{ chainId: toHex(chain.id) }]);
  if (await there()) return;
  say(`Approve the switch to ${name} in your wallet`);
  try {
    await change();
  } catch (e) {
    if (final(e)) throw e;
    say(`Approve adding ${name} in your wallet`);
    try {
      await ask('wallet_addEthereumChain', [details(chain)]);
    } catch (refusal) {
      if (final(refusal)) throw refusal;
      throw new Error(
        `Your wallet could not add ${name}. Add it by hand with the RPC ${chain.rpc}, chain ID ${chain.id} and coin ${chain.symbol}, then pay again.`,
      );
    }
    // Most wallets switch as part of adding.
    if (!(await there())) await change();
  }
  // Some wallets answer before the switch is done.
  for (let i = 0; i < 10; i++) {
    if (await there()) return;
    await sleep(300);
  }
  throw new Error(`Your wallet is still on another network. Choose ${name} there, then pay again.`);
}

const payWith = (provider) => async (chain, to, value, page) => {
  const ask = (method, params) => provider.request({ method, params });
  try {
    const [from] = await ask('eth_requestAccounts');
    await useNetwork(ask, chain, page.say);
    await needCoins(chain, from, value);
    page.onAccount(from);
    page.say('Approve the payment in your wallet');
    // With the chain id a wallet refuses to pay on any other network.
    const payment = { from, to, value: toHex(value), chainId: toHex(chain.id) };
    return await ask('eth_sendTransaction', [payment]);
  } catch (e) {
    if (rejected(e)) throw new Error('You cancelled in your wallet.');
    if (e.code === BUSY)
      throw new Error('Your wallet still has an open question. Answer it there, then pay again.');
    throw e.message ? e : new Error('The wallet refused.');
  }
};

export async function find() {
  dispatchEvent(new Event('eip6963:requestProvider')); // wallets answer before this returns
  const list = [...announced.values()].map(({ info, provider }) => ({
    name: info.name,
    icon: info.icon,
    pay: payWith(provider),
  }));
  if (!list.length && window.ethereum) list.push({ name: 'Browser wallet', pay: payWith(window.ethereum) });
  return list;
}
