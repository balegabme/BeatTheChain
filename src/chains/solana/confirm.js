// Sends transactions and waits until the network confirms them.
import { build } from './transaction.js';
import { GIVE_UP_MS, sleep } from '../util.js';
import { rpc } from '../rpc.js';

export const blockhash = async (chain) =>
  (await rpc(chain.rpc, 'getLatestBlockhash', [{ commitment: 'confirmed' }])).value.blockhash;

/** Listens for confirmations over a websocket: public RPCs limit polling hard. */
export function listen(chain) {
  const waiting = new Map();
  const subs = new Map();
  let id = 0;
  let ws;
  const ready = new Promise((resolve) => {
    try {
      ws = new WebSocket(chain.rpc.replace(/^http/, 'ws'));
    } catch {
      return resolve(false);
    }
    ws.onopen = () => resolve(true);
    ws.onerror = ws.onclose = () => {
      ws = null;
      resolve(false);
    };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.method === 'signatureNotification') {
        const { context, value } = m.params.result;
        subs.get(m.params.subscription)?.(value.err, context.slot);
      } else if (waiting.has(m.id) && m.result !== undefined) {
        subs.set(m.result, waiting.get(m.id));
        waiting.delete(m.id);
      }
    };
  });
  return {
    ready,
    on(hash, cb) {
      if (ws?.readyState === 1) {
        waiting.set(++id, cb);
        ws.send(
          JSON.stringify({
            jsonrpc: '2.0',
            id,
            method: 'signatureSubscribe',
            params: [hash, { commitment: 'confirmed' }],
          }),
        );
      }
    },
    close() {
      ws?.close();
    },
  };
}

const CHECK_MS = 700; // the socket is quicker, this is for the answers it misses
const CHECK_MANY_MS = 2500; // the public node limits how often we may ask

/** Resolves to the slot when the network marks the transaction as "confirmed". */
export async function confirm(chain, { raw, hash }, mode) {
  mode.socket ??= listen(chain);
  await mode.socket.ready;
  let done = false;
  let failed = null;
  let slot;
  let wake;
  const hit = (err, at) => {
    slot = at;
    failed = err;
    done = true;
    wake?.();
  };
  const hand = () =>
    rpc(chain.rpc, 'sendTransaction', [raw, { encoding: 'base64', skipPreflight: true, maxRetries: 5 }]);
  mode.socket.on(hash, hit);
  let lastError;
  await hand().catch((e) => {
    lastError = e;
  });
  const deadline = performance.now() + GIVE_UP_MS;
  for (let i = 1; !done && performance.now() < deadline; i++) {
    await Promise.race([
      new Promise((r) => {
        wake = r;
      }),
      sleep(mode.many ? CHECK_MANY_MS : CHECK_MS),
    ]);
    if (done) break;
    try {
      const st = (await rpc(chain.rpc, 'getSignatureStatuses', [[hash]])).value[0];
      if (st && (st.err || st.confirmationStatus !== 'processed')) hit(st.err, st.slot);
      else if (!st && (mode.many || i % 3 === 0))
        await hand().catch((e) => {
          lastError = e;
        });
    } catch {
      /* limited, the socket still listens */
    }
  }
  if (!done) throw new Error(lastError?.message || 'No confirmation after 60 seconds');
  if (failed) throw new Error('A transaction failed on the chain');
  return slot;
}

/** Sends one transaction outside a race and waits for it. */
export async function submit(chain, keys, instructions) {
  const mode = {};
  const tx = build(keys, instructions, await blockhash(chain));
  try {
    await confirm(chain, tx, mode);
  } finally {
    mode.socket?.close();
  }
  return tx.hash;
}
