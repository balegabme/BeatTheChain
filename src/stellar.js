// Stellar. Payments, data entries, the exchange and assets are part of the network, so every action works without a contract.
import { ed25519 } from '@noble/curves/ed25519.js';
import { bytesToHex, hexToBytes } from 'viem';
import { XLM } from './deployed.js';
import { GIVE_UP_MS, b64, maxTx, rpc, sleep, unb64 } from './common.js';
import * as x from './xdr.js';

const NETWORK = x.hash(x.text('Test SDF Network ; September 2015'));
const COIN = 10_000_000n; // stroops in one XLM
const RESERVE = COIN / 2n; // locked per account entry, returned when the entry is removed
const BID = 10_000; // the most we offer per operation, in stroops. The network charges the going rate, normally 100.
const POLL_MS = 200;
export const MAX_OPS = 100; // per transaction, set by the network
const GOLD = { code: 'GOLD', issuer: XLM.arena };
const TRADE = COIN;
const ROOM = 1000n * COIN;

export const address = (key) => x.encodeAddress(ed25519.getPublicKey(hexToBytes(key)));
export const isAddress = (a) => {
  try {
    x.decodeAddress(a);
    return true;
  } catch {
    return false;
  }
};
export const isHash = (h) => typeof h === 'string' && /^[0-9a-f]{64}$/.test(h);
/** A second account made from the first key, so there is nothing extra to save. */
export const childKey = (key, name) => bytesToHex(x.hash(x.concat(hexToBytes(key), x.text(name))));
const artistKey = (key) => childKey(key, 'artist'); // issues the NFTs of a mint run

async function horizon(chain, path) {
  const res = await fetch(chain.horizon + path);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Horizon answered ${res.status}`);
  return res.json();
}

/** Balance and transaction number, straight from the ledger. Null if the account does not exist. */
async function state(chain, a) {
  const key = b64(x.concat(x.int(0), x.account(a)));
  const { entries } = await rpc(chain.rpc, 'getLedgerEntries', { keys: [key] });
  if (!entries?.length) return null;
  const v = new DataView(unb64(entries[0].xdr).buffer);
  return { balance: v.getBigInt64(40), sequence: v.getBigInt64(48) }; // after the entry type and the account id
}
export const balance = async (chain, a) => (await state(chain, a))?.balance ?? 0n;

/** Everything here is an upper limit. What is not used comes back when the wallet closes. */
export async function quote(chain, _address, action = 'send') {
  const n = maxTx(chain);
  const fee = BigInt(chain.feeWei ?? 0);
  const count = BigInt(n);
  const operations = { hits: count * BigInt(MAX_OPS), mint: count * 4n + 4n }[action] ?? count + 6n;
  const locked = { game: RESERVE, swap: RESERVE + TRADE * 2n, mint: RESERVE * (count + 2n) }[action] ?? 0n;
  const network = RESERVE * 2n + locked + operations * BigInt(BID);
  return { n, fee, network, total: network + fee, enough: network + fee };
}

/** Builds and signs a transaction. The first key pays. */
export function build(keys, operations, sequence) {
  const body = x.transaction({
    source: address(keys[0]),
    fee: BID * operations.length,
    sequence,
    until: Math.floor(Date.now() / 1000) + 180,
    operations,
  });
  const id = x.hash(x.concat(NETWORK, x.TX, body));
  const signatures = keys.map((k) =>
    x.concat(ed25519.getPublicKey(hexToBytes(k)).slice(-4), x.blob(ed25519.sign(id, hexToBytes(k)))),
  );
  return { raw: b64(x.concat(x.TX, body, x.list(signatures))), hash: bytesToHex(id).slice(2) };
}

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

const nftOf = (issuer, i) => ({ code: `BEAT${i + 1}`, issuer });
/** What the wallet holds besides XLM, read straight from the ledger: the monster, GOLD, and the NFTs from its own artist. */
async function holdings(chain, key) {
  const me = x.account(address(key));
  const issuer = address(artistKey(key));
  const wanted = [GOLD, ...Array.from({ length: 150 }, (_, i) => nftOf(issuer, i))];
  const lines = wanted.map((a) => b64(x.concat(x.int(1), me, x.asset(a))));
  const monster = b64(x.concat(x.int(3), me, x.blob(x.text('monster'))));
  const { entries } = await rpc(chain.rpc, 'getLedgerEntries', { keys: [monster, ...lines] });
  const found = new Map((entries ?? []).map((e) => [e.key, unb64(e.xdr)]));
  // An entry starts with its own key. In a trust line the balance comes next.
  const assets = wanted.flatMap((a, i) => {
    const e = found.get(lines[i]);
    return e ? [{ ...a, amount: new DataView(e.buffer).getBigInt64(unb64(lines[i]).length) }] : [];
  });
  return { data: found.has(monster) ? ['monster'] : [], assets };
}

export async function prepare(chain, key, q, mode, action = 'send') {
  const me = address(key);
  const keys = [key];
  let make = () => [payment(me, 1n)];
  if (action === 'game')
    make = (i) => [x.setData('monster', `hit ${i + 1}: ${Math.max(0, 100 - 13 * (i + 1))} HP left`)()];
  if (action === 'swap') {
    if (!(await holdings(chain, key)).assets.some((a) => a.code === GOLD.code))
      mode.setup = await submit(chain, keys, [x.trust(GOLD, ROOM)()]);
    // Back and forth. Selling a little less than was bought keeps the wallet from running out.
    make = (i) => [i % 2 ? x.swap(GOLD, (TRADE * 95n) / 100n, me, null)() : x.swap(null, TRADE, me, GOLD)()];
  }
  if (action === 'mint') {
    const artist = artistKey(key);
    const issuer = address(artist);
    const had = (await holdings(chain, key)).assets.filter((a) => a.issuer === issuer).length;
    if (!(await state(chain, issuer)))
      mode.setup = await submit(chain, keys, [x.createAccount(issuer, RESERVE * 2n)()]);
    keys.push(artist);
    // An NFT on Stellar is an asset with a supply of one.
    make = (i) => {
      const nft = nftOf(issuer, had + i);
      return [x.trust(nft, 1n)(), payment(me, 1n, nft, issuer)];
    };
  }
  let { sequence } = await state(chain, me);
  if (action === 'hits') {
    // Each hit is a payment. The race packs the hits made since the last ledger into the next transaction.
    mode.pack = (count) =>
      build(
        keys,
        Array.from({ length: count }, () => payment(XLM.arena, 1n)),
        ++sequence,
      );
    mode.closed = await beat(chain);
    return [];
  }
  return Array.from({ length: q.n }, (_, i) => build(keys, make(i), sequence + BigInt(i) + 1n));
}
const payment = (to, amount, a, source) => x.payment(to, amount, a)(source);

export async function send(chain, key, to, value) {
  if (value === null) return close(chain, key, to);
  const op = (await state(chain, to)) ? payment(to, value) : x.createAccount(to, value)();
  return { sent: value, hash: await submit(chain, [key], [op]) };
}

/** Gives back test tokens, removes what the wallet stored and merges it into `to`. That also returns the reserve. */
async function close(chain, key, to) {
  const me = address(key);
  const mine = await state(chain, me);
  if (!mine) return { sent: 0n };
  const artist = artistKey(key);
  const issuer = address(artist);
  const theirs = await balance(chain, issuer);
  const { data, assets } = await holdings(chain, key);
  const start = mine.balance + theirs;
  const cleanup = [
    ...data.map((name) => x.setData(name, null)()),
    ...assets.flatMap((a) => [...(a.amount ? [payment(a.issuer, a.amount, a)] : []), x.trust(a, 0n)()]),
  ];
  let paid = 0n;
  while (cleanup.length > MAX_OPS - 2)
    paid += await feeOf(chain, await submit(chain, [key], cleanup.splice(0, MAX_OPS - 2)));
  const operations = [...cleanup, ...(theirs ? [x.merge(me)(issuer)] : []), x.merge(to)()];
  const hash = await submit(chain, theirs ? [key, artist] : [key], operations);
  return { sent: start - paid - (await feeOf(chain, hash)), hash };
}
/** The fee that was really charged. */
const feeOf = async (chain, hash) =>
  new DataView(unb64((await rpc(chain.rpc, 'getTransaction', { hash })).resultXdr).buffer).getBigInt64(0);

const KIND = {
  send: ['payment'],
  game: ['manage_data'],
  swap: ['path_payment_strict_send'],
  mint: ['change_trust', 'payment'],
  hits: ['payment'],
};
export async function verify(chain, hashes, action = 'send') {
  const found = await Promise.all(
    hashes.map((h) => horizon(chain, `/transactions/${h}/operations?limit=${MAX_OPS}`)),
  );
  const lists = found.map((f) => f?._embedded.records ?? []);
  const payer = lists[0][0]?.source_account;
  const right = (o) =>
    o.transaction_successful &&
    (action !== 'hits' || o.to === XLM.arena) &&
    (action !== 'send' || o.to === o.from);
  if (
    lists.some(
      (l) =>
        !l.length ||
        l[0].source_account !== payer ||
        !l.every(right) ||
        KIND[action].some((k) => !l.some((o) => o.type === k)),
    )
  )
    throw new Error('Transactions not found');
  return lists.reduce((n, l) => n + l.length, 0); // in a hits race this is the player's score, counted by the chain
}

export async function blockMs(chain) {
  try {
    const {
      _embedded: { records },
    } = await horizon(chain, '/ledgers?order=desc&limit=20');
    return (Date.parse(records[0].closed_at) - Date.parse(records.at(-1).closed_at)) / (records.length - 1);
  } catch {
    return LEDGER_MS; // only the simulation asks, and the usual speed is good enough for that
  }
}

// A ledger closes about every 5 s. Measured on 2026-12-28: a transaction sent up to 3.5 s after a close makes the next one, a later one never did.
export const LEDGER_MS = 5000;
export const SEND_AT = 3000;
const FRESH = 300_000;
let sightings = [];
let pending = null;
/**
 * The moment of the last close, from the times at which we saw ledgers close (oldest first).
 * We see each close 0.1 to 0.6 s late, so the earliest sighting on the 5 s beat is the best one.
 * Now and then a ledger closes 1 to 2 s late. Those stragglers are left out by staying near the middle sighting.
 */
export function beatOf(seen) {
  const last = seen.at(-1);
  const half = LEDGER_MS / 2;
  const off = seen
    .map((t) => ((((t - last + half) % LEDGER_MS) + LEDGER_MS) % LEDGER_MS) - half)
    .sort((a, b) => a - b);
  const best = off.find((o) => o >= off[(off.length - 1) >> 1] - 700);
  return last + best - (best > 0 ? LEDGER_MS : 0);
}
/** Waits until the next ledger closes. Asks every 0.2 s without waiting for the last answer, so one slow answer does no harm. */
const nextClose = (chain) =>
  (pending ??= new Promise((ok, no) => {
    const from = performance.now();
    let first = Infinity;
    let done = false;
    const id = setInterval(() => {
      if (performance.now() - from > 60_000) {
        clearInterval(id);
        return no(new Error('Stellar has not closed a ledger for a while. Try again later'));
      }
      rpc(chain.rpc, 'getLatestLedger', {}, 4000)
        .then(({ sequence }) => {
          if (sequence > first && !done) {
            done = true;
            clearInterval(id);
            sightings.push(performance.now());
            ok();
          }
          first = Math.min(first, sequence);
        })
        .catch(() => {});
    }, 200);
  }).finally(() => {
    pending = null;
  }));
/** Watches ledgers until there are enough recent sightings to know the beat, and returns it. */
export async function beat(chain, enough = 2) {
  for (;;) {
    sightings = sightings.filter((t) => performance.now() - t < FRESH);
    if (sightings.length >= enough) return beatOf(sightings);
    await nextClose(chain);
  }
}

/** Friendbot gives a new testnet account 10,000 XLM. */
export async function friendbot(chain, a) {
  const res = await fetch(`${chain.friendbot}/?addr=${a}`);
  if (!res.ok) throw new Error(`Friendbot answered ${res.status}`);
}
