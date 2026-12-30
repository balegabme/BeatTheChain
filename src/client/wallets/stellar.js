// Stellar wallets. Varial (formerly Freighter) talks through window messages, which still carry its old name. We ask it
// directly, because only then can the page wait for the switch to Test Net. The others come from Stellar Wallets Kit.
import { balance, broadcast, draft, friendbot, sleep } from '../../chains/engine.js';
import { b64 } from '../../chains/util.js';
import { PASSPHRASE } from '../../chains/stellar/transaction.js';
import { needCoins } from './need-coins.js';

const VARIAL = 'Varial';
export const GET = [{ name: VARIAL, url: 'https://varialwallet.com' }];
const ASK = 'FREIGHTER_EXTERNAL_MSG_REQUEST';
const ANSWER = 'FREIGHTER_EXTERNAL_MSG_RESPONSE';
const DETECT_MS = 1000;
const SWITCH_WITHIN_S = 180;
const FREE_COIN_TRIES = 3;

/** Without `ms` it waits as long as the player needs. */
function ask(type, extra = {}, ms = 0) {
  const messageId = Date.now() + Math.random();
  return new Promise((ok, no) => {
    const end = (settle, value) => {
      removeEventListener('message', hear);
      clearTimeout(timer);
      settle(value);
    };
    const hear = ({ source, data }) => {
      // The extension really spells it "messagedId".
      if (source !== window || data?.source !== ANSWER || data.messagedId !== messageId) return;
      const { apiError, error } = data;
      if (apiError || error) end(no, new Error(apiError?.message ?? String(error)));
      else end(ok, data);
    };
    const timer = ms && setTimeout(() => end(no, new Error('No answer')), ms);
    addEventListener('message', hear);
    postMessage({ source: ASK, messageId, type, ...extra }, location.origin);
  });
}

/** Varial cannot be told to change its network, so this waits until the player has done it. */
async function testNet({ say, open }) {
  for (let i = 0; i < SWITCH_WITHIN_S && open(); i++) {
    const { networkDetails: now } = await ask('REQUEST_NETWORK_DETAILS', {}, DETECT_MS).catch(() => ({}));
    if (!now?.networkPassphrase || now.networkPassphrase === PASSPHRASE) return;
    say(
      `${VARIAL} is on ${now.networkName || 'another network'}. Switch it to Test Net and the payment opens`,
    );
    await sleep(1000);
  }
  throw new Error(`${VARIAL} is not on Test Net yet. Switch it there, then pay again.`);
}
/** The test network gives every new account free coins, so a wallet that was never used there can pay too. */
async function openAccount(chain, account, say) {
  if (await balance(chain, account)) return;
  say('Your account is new on Test Net. Getting free test XLM for it');
  for (let attempt = 0; attempt < FREE_COIN_TRIES; attempt++) {
    // The service can answer with an error and still open the account, so only the balance counts.
    await friendbot(chain, account).catch(() => {});
    for (let i = 0; i < 6; i++) {
      if (await balance(chain, account)) return;
      await sleep(1000);
    }
  }
  const error = new Error('The test network gave your account no coins. Get some with the link below.');
  throw Object.assign(error, { needsCoins: true });
}

const varial = {
  name: VARIAL,
  address: async () => (await ask('REQUEST_ACCESS')).publicKey,
  ready: testNet,
  async sign(transactionXdr, accountToSign, networkPassphrase) {
    const question = { transactionXdr, networkPassphrase, accountToSign };
    return (await ask('SUBMIT_TRANSACTION', question)).signedTransaction;
  },
};

const payWith = (wallet) => async (chain, to, value, page) => {
  try {
    const from = await wallet.address();
    if (!from) throw new Error('The wallet shared no account.');
    await wallet.ready?.(page);
    await openAccount(chain, from, page.say);
    await needCoins(chain, from, value);
    const transaction = await draft(chain, from, to, value);
    page.onAccount(from);
    // A browser opens one window per click, and the first click went to the question for the address.
    if (wallet.website) await page.click(`Sign in ${wallet.name}`);
    page.say(`Approve the payment in ${wallet.name}`);
    const signed = await wallet.sign(b64(transaction), from, PASSPHRASE);
    if (!signed) throw new Error('The wallet did not sign.');
    return await broadcast(chain, signed);
  } catch (e) {
    throw e instanceof Error ? e : new Error(e?.message || 'The wallet refused.'); // the kit throws plain objects
  }
};

export async function find() {
  const [found, others] = await Promise.all([
    ask('REQUEST_CONNECTION_STATUS', {}, DETECT_MS).catch(() => null),
    import('./stellar-kit.js').then(({ kitWallets }) => kitWallets()).catch(() => []),
  ]);
  return [...(found?.isConnected ? [varial] : []), ...others].map((wallet) => ({
    name: wallet.name,
    website: wallet.website,
    pay: payWith(wallet),
  }));
}
