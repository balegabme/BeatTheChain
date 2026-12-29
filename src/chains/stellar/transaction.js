// Signs Stellar transactions, sends them and waits for the ledger.
import { bytesToHex, hexToBytes } from 'viem';
import { ed25519 } from '@noble/curves/ed25519.js';
import { address, state } from './account.js';
import { GIVE_UP_MS, b64, sleep, unb64 } from '../util.js';
import { rpc } from '../rpc.js';
import * as x from './xdr.js';

export const PASSPHRASE = 'Test SDF Network ; September 2015';
const NETWORK = x.hash(x.text(PASSPHRASE));
export const BID = 10_000; // the most we offer per operation, in stroops. The network charges the going rate.
export const GOING_RATE = 100n; // what it normally is
const POLL_MS = 200;
export const MAX_OPS = 100; // per transaction, set by the network

const compile = (source, operations, sequence) =>
  x.transaction({
    source,
    fee: BID * operations.length,
    sequence,
    until: Math.floor(Date.now() / 1000) + 180,
    operations,
  });

/** Builds and signs a transaction. The first key pays. */
export function build(keys, operations, sequence) {
  const body = compile(address(keys[0]), operations, sequence);
  const id = x.hash(x.concat(NETWORK, x.TX, body));
  const signatures = keys.map((k) =>
    x.concat(ed25519.getPublicKey(hexToBytes(k)).slice(-4), x.blob(ed25519.sign(id, hexToBytes(k)))),
  );
  return { raw: b64(x.concat(x.TX, body, x.list(signatures))), hash: bytesToHex(id).slice(2) };
}

/** The same without signatures, for a wallet to add its own. */
export const unsigned = (source, operations, sequence) =>
  x.concat(x.TX, compile(source, operations, sequence), x.list([]));

/** Resolves when the transaction is in a closed ledger. On Stellar that is final. */
export function confirm(chain, { raw, hash }) {
  return new Promise((ok, no) => {
    const from = performance.now();
    let asking = 0;
    let over = false;
    const end = (error) => {
      if (over) return;
      over = true;
      clearInterval(id);
      error ? no(error) : ok();
    };
    // Asks on a fixed rhythm without waiting for the last answer, so one request that hangs does not hold up the race.
    const id = setInterval(async () => {
      if (performance.now() - from > GIVE_UP_MS) return end(new Error('No confirmation for 60 seconds'));
      if (asking >= 10) return;
      asking++;
      try {
        const r = await rpc(chain.rpc, 'getTransaction', { hash }, 4000);
        if (r.status === 'SUCCESS') end();
        if (r.status === 'FAILED')
          end(new Error(`A transaction failed on the chain (${resultCode(r.resultXdr)})`));
      } catch {
        /* a network hiccup, the next question is already on its way */
      }
      asking--;
    }, POLL_MS);
    (async () => {
      for (let tries = 0; !over; tries++) {
        try {
          const r = await rpc(chain.rpc, 'sendTransaction', { transaction: raw }, 2000);
          // Refused on a second try can also mean that the first one arrived after all. The questions above find that out.
          if (r.status === 'ERROR' && !tries)
            end(new Error(`Stellar refused the transaction (${resultCode(r.errorResultXdr)})`));
          if (r.status !== 'TRY_AGAIN_LATER') return;
        } catch {
          /* send it again */
        }
        await sleep(POLL_MS);
      }
    })();
  });
}
/** The number that says why, after the 8-byte fee. */
const resultCode = (xdr) => (xdr ? new DataView(unb64(xdr).buffer).getInt32(8) : 'no reason given');

/** Sends one transaction outside a race and waits for it. */
export async function submit(chain, keys, operations) {
  const s = await state(chain, address(keys[0]));
  if (!s) throw new Error('This Stellar account does not exist yet');
  const tx = build(keys, operations, s.sequence + 1n);
  await confirm(chain, tx);
  return tx.hash;
}
/** Hands in a transaction that a wallet has signed. Returns its hash without waiting for the ledger. */
export async function broadcast(chain, raw) {
  const r = await rpc(chain.rpc, 'sendTransaction', { transaction: raw });
  if (r.status === 'ERROR') throw new Error(`Stellar refused the payment (${resultCode(r.errorResultXdr)})`);
  if (r.status === 'TRY_AGAIN_LATER') throw new Error('Stellar is busy. Try again in a moment.');
  return r.hash;
}
/** The fee that was really charged. */
export const feeOf = async (chain, hash) =>
  new DataView(unb64((await rpc(chain.rpc, 'getTransaction', { hash })).resultXdr).buffer).getBigInt64(0);
