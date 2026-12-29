// Varial (formerly Freighter), the usual Stellar extension. It talks through window messages, which still carry its old name.
import { broadcast, draft } from '../../chains/engine.js';
import { b64 } from '../../chains/util.js';
import { PASSPHRASE } from '../../chains/stellar/transaction.js';

export const USUAL = 'Varial';
const ASK = 'FREIGHTER_EXTERNAL_MSG_REQUEST';
const ANSWER = 'FREIGHTER_EXTERNAL_MSG_RESPONSE';
const DETECT_MS = 1000;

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

async function pay(chain, to, value, onAccount) {
  const { publicKey } = await ask('REQUEST_ACCESS');
  if (!publicKey) throw new Error('The wallet shared no account.');
  const transaction = await draft(chain, publicKey, to, value);
  onAccount(publicKey);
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
