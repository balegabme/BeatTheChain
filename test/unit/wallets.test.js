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
const PAYER = `0x${'33'.repeat(20)}`;
const TO = `0x${'44'.repeat(20)}`;
const HASH = `0x${'55'.repeat(32)}`;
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

/** What the payment screen gives a wallet. It notes what the player was told. */
function payScreen() {
  const told = [];
  const screen = { told, payer: '', say: (text) => told.push(text), open: () => true };
  screen.onAccount = (address) => (screen.payer = address);
  return screen;
}

/** An EVM wallet on Ethereum. `quirks` replaces the answers to single methods. */
function evmWallet(quirks = {}) {
  const wallet = { on: '0x1', known: false, asked: [], paid: [] };
  const answers = {
    eth_accounts: () => (wallet.shared ? [PAYER] : []),
    eth_requestAccounts: () => {
      wallet.shared = true;
      return [PAYER];
    },
    eth_chainId: () => wallet.on,
    wallet_switchEthereumChain: ([{ chainId }]) => {
      if (!wallet.known) throw Object.assign(new Error('Unrecognized chain ID'), { code: 4902 });
      wallet.on = chainId;
      return null;
    },
    wallet_addEthereumChain: ([network]) => {
      wallet.known = network;
      return null;
    },
    eth_sendTransaction: ([payment]) => {
      wallet.paid.push(payment);
      return HASH;
    },
    ...quirks,
  };
  const request = async ({ method, params }) => {
    wallet.asked.push(method);
    if (!answers[method]) throw Object.assign(new Error(`No ${method}`), { code: -32601 });
    return answers[method](params);
  };
  return Object.assign(wallet, { provider: { request, on() {}, removeListener() {} } });
}
let count = 0;
async function connect({ provider }) {
  const name = `Test wallet ${++count}`;
  await walletsFor(base); // loads the code that listens
  const event = new Event('eip6963:announceProvider');
  event.detail = {
    info: { uuid: name, name, rdns: `test.wallet${count}`, icon: 'data:image/png,' },
    provider,
  };
  page.dispatchEvent(event);
  const wallets = await walletsFor(base);
  assert.equal(wallets.length, count, 'every announced wallet once');
  return wallets.find((w) => w.name === name);
}
const fail = (code, message) => () => {
  throw Object.assign(new Error(message), { code });
};

test('an EVM wallet without the test network gets it added and pays there', async (t) => {
  fakeNode(t, { eth_getBalance: '0xffff' });
  const extension = evmWallet();
  const wallet = await connect(extension);
  const screen = payScreen();
  assert.equal(await wallet.pay(base, TO, 255n, screen), HASH);
  assert.equal(screen.payer, PAYER);
  assert.equal(extension.known.rpcUrls[0], base.rpc);
  assert.match(extension.known.blockExplorerUrls[0], /^https:/);
  assert.equal(Number(extension.on), base.id);
  const [{ from, to, value }] = extension.paid;
  assert.deepEqual({ from, to, value }, { from: PAYER, to: TO, value: '0xff' });
  // The second time the wallet is there already.
  extension.asked.length = 0;
  await wallet.pay(base, TO, 255n, screen);
  assert.ok(!extension.asked.includes('wallet_switchEthereumChain'));
  assert.ok(!extension.asked.includes('eth_requestAccounts'));
});

test('a wallet that reports an unknown network as a rejection still gets it added', async (t) => {
  fakeNode(t, { eth_getBalance: '0xffff' });
  const extension = evmWallet({
    wallet_switchEthereumChain: fail(4001, 'Unrecognized chain. Try adding it first'),
    wallet_addEthereumChain: ([network]) => {
      extension.on = network.chainId; // this one switches while adding
      return null;
    },
  });
  const wallet = await connect(extension);
  assert.equal(await wallet.pay(base, TO, 1n, payScreen()), HASH);
});

test('a wallet that answers without switching is only asked to pay after the switch', async (t) => {
  fakeNode(t, { eth_getBalance: '0xffff' });
  const extension = evmWallet({ wallet_switchEthereumChain: () => null });
  const wallet = await connect(extension);
  const paid = wallet.pay(base, TO, 1n, payScreen());
  await new Promise((done) => setTimeout(done, 700));
  assert.equal(extension.paid.length, 0);
  extension.on = `0x${base.id.toString(16)}`; // the player switches by hand
  assert.equal(await paid, HASH);
});

test('an EVM wallet is never asked to pay on another network or without coins', async (t) => {
  const cases = [
    [{ wallet_switchEthereumChain: fail(4001, 'User denied') }, /You cancelled/],
    [{ wallet_switchEthereumChain: fail(-32002, 'Already pending') }, /open question/],
    [{ wallet_addEthereumChain: fail(-32602, 'Bad network') }, /chain ID 84532/],
    [{ eth_chainId: () => `0x${base.id.toString(16)}` }, /this run needs/],
  ];
  fakeNode(t, { eth_getBalance: '0x5' });
  for (const [quirks, message] of cases) {
    const extension = evmWallet(quirks);
    const wallet = await connect(extension);
    await assert.rejects(wallet.pay(base, TO, 255n, payScreen()), message);
    assert.equal(extension.paid.length, 0);
  }
});

test('a Solana wallet signs a transfer that we send', async (t) => {
  const payer = solanaAddress(KEY);
  const calls = fakeNode(t, {
    getBalance: { value: 1000 },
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
  assert.equal(await wallet.pay(solana, solanaAddress(RUN), 5n, payScreen()), 'hash');
  const sent = unb64(calls.at(-1).params[0]);
  assert.equal(sent[0], 1, 'one signature');
  assert.ok(ed25519.verify(sent.slice(1, 65), sent.slice(65), ed25519.getPublicKey(secret)));
});

test('Varial waits for Test Net, opens a missing account and signs', async (t) => {
  const payer = stellarAddress(KEY);
  let network = 'Public Global Stellar Network ; September 2015';
  let shown;
  globalThis.postMessage = (message) => {
    const answers = {
      REQUEST_CONNECTION_STATUS: { isConnected: true },
      REQUEST_ACCESS: { publicKey: payer },
      REQUEST_NETWORK_DETAILS: { networkDetails: { networkName: 'Main Net', networkPassphrase: network } },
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
  const account = Buffer.alloc(100);
  account.writeBigInt64BE(10_000n * 10n ** 7n, 40);
  let opened = false;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url).startsWith(stellar.friendbot)) {
      opened = true;
      return Response.json({});
    }
    const { id, method } = JSON.parse(options.body);
    const result = {
      getLedgerEntries: { entries: opened ? [{ xdr: account.toString('base64') }] : [] },
      sendTransaction: { status: 'PENDING', hash: 'hash' },
    }[method];
    return Response.json({ jsonrpc: '2.0', id, result });
  });
  const [wallet] = await walletsFor(stellar);
  assert.equal(wallet.name, 'Varial');
  const screen = payScreen();
  screen.say = (text) => {
    screen.told.push(text);
    if (/Switch it to Test Net/.test(text)) network = PASSPHRASE; // the player does as told
  };
  assert.equal(await wallet.pay(stellar, stellarAddress(RUN), 5n, screen), 'hash');
  assert.ok(opened);
  assert.equal(screen.payer, payer);
  assert.equal(shown.networkPassphrase, PASSPHRASE);
  assert.match(screen.told[0], /Varial is on Main Net/);
  assert.equal(sha256(new TextEncoder().encode(PASSPHRASE)).slice(2, 10), 'cee0302d');
});
