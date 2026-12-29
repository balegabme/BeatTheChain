// Stellar. Payments, data entries, the exchange and assets are part of the network, so every action works without a contract.
import { address, balance, childKey, state } from './account.js';
import { BID, GOING_RATE, MAX_OPS, build, feeOf, submit, unsigned } from './transaction.js';
import { LEDGER_MS, beat } from './ledger-beat.js';
import { b64, maxTx, unb64 } from '../util.js';
import { rpc } from '../rpc.js';
import { XLM } from '../deployed.js';
import * as x from './xdr.js';
export { address, balance, friendbot, isAddress, isHash } from './account.js';
export { broadcast, confirm } from './transaction.js';

const COIN = 10_000_000n; // stroops in one XLM
const RESERVE = COIN / 2n; // locked per account entry, returned when the entry is removed
const GOLD = { code: 'GOLD', issuer: XLM.arena };
const TRADE = COIN;
const ROOM = 1000n * COIN;
const artistKey = (key) => childKey(key, 'artist'); // issues the NFTs of a mint run

async function horizon(chain, path) {
  const res = await fetch(chain.horizon + path);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Horizon answered ${res.status}`);
  return res.json();
}

// Operations the network charges for: per action with its cleanup, and for the setup and the refund of a run.
const CHARGED = { mint: [4n, 3n], swap: [1n, 4n], game: [1n, 2n] };

/** Everything here but `usual` is an upper limit. What is not used comes back when the wallet closes. */
export async function quote(chain, _address, action = 'send') {
  const n = maxTx(chain);
  const fee = BigInt(chain.feeWei ?? 0);
  const count = BigInt(n);
  const operations = { hits: count * BigInt(MAX_OPS), mint: count * 4n + 4n }[action] ?? count + 6n;
  const locked = { game: RESERVE, swap: RESERVE + TRADE * 2n, mint: RESERVE * (count + 2n) }[action] ?? 0n;
  const network = RESERVE * 2n + locked + operations * BigInt(BID);
  const [each, other] = CHARGED[action] ?? [1n, 1n];
  const usual = { each: each * GOING_RATE, other: other * GOING_RATE };
  return { n, fee, usual, network, total: network + fee, enough: network + fee };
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

/** An account that does not exist yet has to be created with its first coins. */
const transfer = async (chain, to, value) =>
  (await state(chain, to)) ? payment(to, value) : x.createAccount(to, value)();

export async function send(chain, key, to, value) {
  if (value === null) return close(chain, key, to);
  return { sent: value, hash: await submit(chain, [key], [await transfer(chain, to, value)]) };
}
/** A payment for the player's own wallet to sign. */
export async function draft(chain, from, to, value) {
  const payer = await state(chain, from);
  if (!payer) throw new Error('This account has no test XLM yet.');
  return unsigned(from, [await transfer(chain, to, value)], payer.sequence + 1n);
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
