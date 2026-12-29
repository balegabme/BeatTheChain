// Varial (formerly Freighter), the usual Stellar extension. It talks through window messages, which still carry its old name.
import { balance, broadcast, draft, friendbot, sleep } from '../../chains/engine.js';
import { b64 } from '../../chains/util.js';
import { PASSPHRASE } from '../../chains/stellar/transaction.js';
import { needCoins } from './need-coins.js';

export const USUAL = 'Varial';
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
      `${USUAL} is on ${now.networkName || 'another network'}. Switch it to Test Net and the payment opens`,
    );
    await sleep(1000);
  }
  throw new Error(`${USUAL} is not on Test Net yet. Switch it there, then pay again.`);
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

async function pay(chain, to, value, page) {
  const { publicKey } = await ask('REQUEST_ACCESS');
  if (!publicKey) throw new Error('The wallet shared no account.');
  await testNet(page);
  await openAccount(chain, publicKey, page.say);
  await needCoins(chain, publicKey, value);
  const transaction = await draft(chain, publicKey, to, value);
  page.onAccount(publicKey);
  page.say(`Approve the payment in ${USUAL}`);
  const { signedTransaction } = await ask('SUBMIT_TRANSACTION', {
    transactionXdr: b64(transaction),
    networkPassphrase: PASSPHRASE,
    accountToSign: publicKey,
  });
  if (!signedTransaction) throw new Error('The wallet did not sign.');
  return broadcast(chain, signedTransaction);
}

export async function find() {
  const found = await ask('REQUEST_CONNECTION_STATUS', {}, DETECT_MS).catch(() => null);
  return found?.isConnected ? [{ name: USUAL, pay }] : [];
}
