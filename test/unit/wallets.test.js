// The wallet code against stand-ins for the extensions. They sign with real keys, and no network is used.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sha256 } from 'viem';
import { ed25519 } from '@noble/curves/ed25519.js';
import { CHAINS } from '../../src/chains/list.js';
import { address as solanaAddress } from '../../src/chains/solana/address.js';
import { address as stellarAddress } from '../../src/chains/stellar/account.js';
import { PASSPHRASE } from '../../src/chains/stellar/transaction.js';
import { unb64 } from '../../src/chains/util.js';

const page = new EventTarget();
Object.assign(globalThis, {
  window: globalThis,
  location: { origin: 'http://localhost' },
  addEventListener: page.addEventListener.bind(page),
  removeEventListener: page.removeEventListener.bind(page),
  dispatchEvent: page.dispatchEvent.bind(page),
});
const { walletsFor } = await import('../../src/client/wallets/index.js');

const base = CHAINS.find((c) => c.name === 'Base');
const solana = CHAINS.find((c) => c.svm);
const stellar = CHAINS.find((c) => c.xlm);
const KEY = `0x${'11'.repeat(32)}`;
const RUN = `0x${'22'.repeat(32)}`;
const secret = Buffer.from(KEY.slice(2), 'hex');

/** Answers the calls to a chain from `answers` and notes them in `calls`. */
function fakeNode(t, answers) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (_url, { body }) => {
    const { id, method, params } = JSON.parse(body);
    calls.push({ method, params });
    const answer = answers[method];
    assert.ok(answer, `no answer for ${method}`);
    return Response.json({ jsonrpc: '2.0', id, result: answer });
  });
  return calls;
}

test('an EVM wallet that announces itself gets the network added and pays', async () => {
  const asked = [];
  let known = false;
  const provider = {
    request: async ({ method, params }) => {
      asked.push(method);
      if (method === 'eth_requestAccounts') return ['0xpayer'];
      if (method === 'wallet_switchEthereumChain' && !known)
        throw Object.assign(new Error('Unknown'), { code: 4902 });
      if (method === 'wallet_addEthereumChain') known = params[0].rpcUrls[0] === base.rpc;
      if (method === 'eth_sendTransaction') {
        assert.deepEqual(params, [{ from: '0xpayer', to: '0xrun', value: '0xff' }]);
        return '0xhash';
      }
      return null;
    },
  };
  page.addEventListener('eip6963:requestProvider', () => {
    const event = new Event('eip6963:announceProvider');
    event.detail = { info: { uuid: '1', name: 'Test wallet' }, provider };
    page.dispatchEvent(event);
  });
  const [wallet, ...others] = await walletsFor(base);
  assert.equal(wallet.name, 'Test wallet');
  assert.equal(others.length, 0);
  let payer;
  assert.equal(await wallet.pay(base, '0xrun', 255n, (a) => (payer = a)), '0xhash');
  assert.equal(payer, '0xpayer');
  assert.ok(asked.includes('wallet_addEthereumChain'));
  provider.request = async () => {
    throw Object.assign(new Error('User denied'), { code: 4001 });
  };
  await assert.rejects(
    wallet.pay(base, '0xrun', 1n, () => {}),
    /You cancelled/,
  );
});

test('a Solana wallet signs a transfer that we send', async (t) => {
  const payer = solanaAddress(KEY);
  const calls = fakeNode(t, {
    getLatestBlockhash: { value: { blockhash: solanaAddress(RUN) } },
    sendTransaction: 'hash',
  });
  const features = {
    'standard:connect': { connect: async () => ({ accounts: [{ address: payer }] }) },
    'solana:signTransaction': {
      signTransaction: async ({ transaction, chain }) => {
        assert.equal(chain, 'solana:devnet');
        const signed = transaction.slice();
        signed.set(ed25519.sign(transaction.slice(65), secret), 1);
        return [{ signedTransaction: signed }];
      },
    },
  };
  page.addEventListener('wallet-standard:app-ready', ({ detail }) =>
    detail.register({ name: 'Sun', features }),
  );
  const [wallet] = await walletsFor(solana);
  assert.equal(await wallet.pay(solana, solanaAddress(RUN), 5n, () => {}), 'hash');
  const sent = unb64(calls.at(-1).params[0]);
  assert.equal(sent[0], 1, 'one signature');
  assert.ok(ed25519.verify(sent.slice(1, 65), sent.slice(65), ed25519.getPublicKey(secret)));
});

test('Varial gets an unsigned Stellar transaction for the test network', async (t) => {
  const payer = stellarAddress(KEY);
  let shown;
  globalThis.postMessage = (message) => {
    const answers = {
      REQUEST_CONNECTION_STATUS: { isConnected: true },
      REQUEST_ACCESS: { publicKey: payer },
      SUBMIT_TRANSACTION: { signedTransaction: 'c2lnbmVk' },
    };
    if (message.type === 'SUBMIT_TRANSACTION') shown = message;
    const event = new Event('message');
    Object.defineProperty(event, 'source', { value: window });
    event.data = {
      source: 'FREIGHTER_EXTERNAL_MSG_RESPONSE',
      messagedId: message.messageId,
      ...answers[message.type],
    };
    queueMicrotask(() => page.dispatchEvent(event));
  };
  const [wallet] = await walletsFor(stellar);
  assert.equal(wallet.name, 'Varial');
  // The payer has no account on the test network, so the wallet is never asked to sign.
  fakeNode(t, { getLedgerEntries: { entries: [] } });
  await assert.rejects(
    wallet.pay(stellar, stellarAddress(RUN), 5n, () => {}),
    /no test XLM/,
  );
  assert.equal(shown, undefined);
  assert.equal(sha256(new TextEncoder().encode(PASSPHRASE)).slice(2, 10), 'cee0302d');
});
