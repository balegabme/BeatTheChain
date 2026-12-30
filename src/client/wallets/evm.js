// EVM wallets, through wagmi. It finds the wallets, connects them and keeps their quirks out of our code.
import {
  connect,
  createConfig,
  getConnectorClient,
  injected,
  reconnect,
  sendTransaction,
  switchChain,
} from '@wagmi/core';
import { defineChain, http } from 'viem';
import { addChain, switchChain as switchWallet } from 'viem/actions';
import { CHAINS, LOCAL } from '../../chains/list.js';
import { sleep } from '../../chains/engine.js';
import { label } from '../lib/format.js';
import { needCoins } from './need-coins.js';

const REJECTED = 4001; // EIP-1193: the user said no
const BUSY = -32002; // an earlier question is still open in the wallet

const define = (chain) =>
  defineChain({
    id: chain.id,
    name: label(chain),
    nativeCurrency: { name: chain.symbol, symbol: chain.symbol, decimals: 18 },
    rpcUrls: { default: { http: [chain.rpc] } },
    // Optional in the standard, but some wallets insist on it.
    blockExplorers: chain.explorer && {
      default: { name: 'Explorer', url: new URL(chain.explorer).origin },
    },
  });
const networks = [...CHAINS, LOCAL].filter((c) => !c.svm && !c.xlm).map(define);

/** Without storage, wagmi leaves nothing in the browser. Wallets remember this site themselves. */
const config = createConfig({
  chains: networks,
  connectors: [injected()], // wallets that only set window.ethereum
  transports: Object.fromEntries(networks.map((n) => [n.id, http()])),
  storage: null,
});

/** What the wallet itself answered, under the errors of wagmi and viem. */
function answer(error) {
  let e = error;
  while (e.cause) e = e.cause;
  return e;
}
/** Some wallets use the code for "the user said no" when they do not know a network. */
const rejected = ({ code, message }) =>
  code === REJECTED && !/unrecogni|unknown|not (been )?added|addEthereum/i.test(message);
const final = (e) => rejected(e) || e.code === BUSY;

/** Puts the wallet on the test network, and adds the network first where the wallet does not know it. */
async function useNetwork(connector, chain, { say, open }) {
  const chainId = chain.id;
  const there = async () => (await connector.getChainId()) === chainId;
  if (await there()) return;

  let settled = false;
  /** Some wallets switch without telling the page, and players can switch by hand. */
  const seen = async () => {
    while (!settled && open() && !(await there().catch(() => false))) await sleep(500);
  };
  try {
    say(`Approve ${label(chain)} in your wallet`);
    await Promise.race([switchChain(config, { connector, chainId }), seen()]).catch(async (e) => {
      if (final(answer(e))) throw e;
      // wagmi expects error 4902 for an unknown network, and a switch as part of adding it. Some wallets do neither.
      const client = await getConnectorClient(config, { connector, assertChainId: false });
      const change = () => switchWallet(client, { id: chainId });
      await change().catch(async (refusal) => {
        if (final(answer(refusal))) throw refusal;
        await addChain(client, { chain: networks.find((n) => n.id === chainId) });
        if (!(await there())) await change();
      });
      await seen();
    });
  } catch (e) {
    if (final(answer(e))) throw e;
    throw new Error(
      `Your wallet could not add ${label(chain)}. Add it by hand with the RPC ${chain.rpc}, chain ID ${chainId} and coin ${chain.symbol}, then pay again.`,
    );
  } finally {
    settled = true;
  }
}

/** Asks only wallets that have not shared an account with this site yet. */
async function accountOf(connector) {
  const [known] = await reconnect(config, { connectors: [connector] });
  return (known ?? (await connect(config, { connector }))).accounts[0];
}

const payWith = (connector) => async (chain, to, value, page) => {
  try {
    const account = await accountOf(connector);
    await useNetwork(connector, chain, page);
    await needCoins(chain, account, value);
    page.onAccount(account);
    page.say('Approve the payment in your wallet');
    // With the chain id, viem checks the network once more right before it asks.
    return await sendTransaction(config, { connector, account, chainId: chain.id, to, value });
  } catch (e) {
    const cause = answer(e);
    if (rejected(cause)) throw new Error('You cancelled in your wallet.');
    if (cause.code === BUSY)
      throw new Error('Your wallet still has an open question. Answer it there, then pay again.');
    throw cause.message ? cause : new Error('The wallet refused.');
  }
};

export function find() {
  const announced = config.connectors.filter((c) => c.id !== 'injected');
  const others = window.ethereum ? config.connectors.filter((c) => c.id === 'injected') : [];
  return (announced.length ? announced : others).map((connector) => ({
    name: connector.id === 'injected' ? 'Browser wallet' : connector.name,
    icon: connector.icon,
    pay: payWith(connector),
  }));
}
