// Stellar. Payments, data entries, the exchange and assets are part of the network, so every action works without a contract.
import { address, balance, childKey, state } from './account.js';
import { BID, GOING_RATE, MAX_OPS, build, feeOf, submit, unsigned } from './transaction.js';
import { LEDGER_MS, beat } from './ledger-beat.js';
import { b64, unb64 } from '../util.js';
import { rpc } from '../rpc.js';
import { XLM } from '../deployed.js';
import * as x from './xdr.js';
export { address, balance, friendbot, isAddress, isHash } from './account.js';
export { broadcast, confirm } from './transaction.js';

const COIN = 10_000_000n; // stroops in one XLM
const RESERVE = COIN / 2n; // locked per account entry, returned when the entry is removed
const GOLD = { code: 'GOLD', issuer: XLM.arena };
const TRADE = COIN / 100n;
const ROOM = 1000n * COIN;
const LEDGERS = 4; // a run fills three, and one is to spare
const artistKey = (key) => childKey(key, 'artist'); // issues the NFT of a mint run
const nftOf = (key) => ({ code: 'BEAT1', issuer: address(artistKey(key)) });

async function horizon(chain, path) {
  const res = await fetch(chain.horizon + path);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Horizon answered ${res.status}`);
  return res.json();
}

// Operations the network charges for around a run: the setup, the cleanup and the refund.
const AROUND = { send: 1n, game: 2n, swap: 4n, mint: 6n };

/** Everything here but `usual` is an upper limit. What is not used comes back when the wallet closes. */
export async function quote(chain, _address, action = 'send') {
  const n = LEDGERS;
  const fee = BigInt(chain.feeWei ?? 0);
  const operations = BigInt(n * MAX_OPS) + AROUND[action];
  // A swap back gets a little less than the swap before it paid, so a long run needs more than one trade in hand.
  const locked = { game: RESERVE, swap: RESERVE + TRADE * 20n, mint: RESERVE * 3n }[action] ?? 0n;
  const network = RESERVE * 2n + locked + operations * BigInt(BID);
  const usual = { each: GOING_RATE, other: AROUND[action] * GOING_RATE };
  return { n, fee, usual, network, total: network + fee, enough: network + fee };
}

/** What the wallet holds besides XLM, read straight from the ledger: the monster, GOLD and its NFTs. */
async function holdings(chain, key) {
  const me = x.account(address(key));
  const wanted = [GOLD, nftOf(key)];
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

/** Gets the wallet ready. The transactions are signed during the run, because their size depends on the player. */
export async function prepare(chain, key, _q, mode, action = 'send') {
  const me = address(key);
  const keys = [key];
  let make = () => payment(XLM.arena, 1n);
  if (action === 'game')
    make = (i) => x.setData('monster', `hit ${i + 1}: ${Math.max(0, 100 - 13 * ((i % 8) + 1))} HP left`)();
  if (action === 'swap') {
    if (!(await holdings(chain, key)).assets.some((a) => a.code === GOLD.code))
      mode.setup = await submit(chain, keys, [x.trust(GOLD, ROOM)()]);
    // Back and forth. Selling a little less than was bought keeps the wallet from running out.
    make = (i) => (i % 2 ? x.swap(GOLD, (TRADE * 95n) / 100n, me, null)() : x.swap(null, TRADE, me, GOLD)());
  }
  if (action === 'mint') {
    // An NFT on Stellar is an asset of its own. This one is an edition: every mint issues one more copy.
    const nft = nftOf(key);
    const setup = [];
    if (!(await state(chain, nft.issuer))) setup.push(x.createAccount(nft.issuer, RESERVE * 2n)());
    if (!(await holdings(chain, key)).assets.some((a) => a.code === nft.code))
      setup.push(x.trust(nft, ROOM)());
    if (setup.length) mode.setup = await submit(chain, keys, setup);
    keys.push(artistKey(key));
    make = () => payment(me, 1n, nft, nft.issuer);
  }
  let { sequence } = await state(chain, me);
  let made = 0;
  mode.pack = (count) =>
    build(
      keys,
      Array.from({ length: count }, () => make(made++)),
      ++sequence,
    );
  mode.closed = await beat(chain);
  return [];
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
  const operations = [...cleanup, ...(theirs ? [x.merge(me)(issuer)] : []), x.merge(to)()];
  const hash = await submit(chain, theirs ? [key, artist] : [key], operations);
  return { sent: start - (await feeOf(chain, hash)), hash };
}
/** What every operation of a run has to be. */
const RIGHT = {
  send: (o) => o.type === 'payment' && o.to === XLM.arena,
  game: (o) => o.type === 'manage_data',
  swap: (o) => o.type === 'path_payment_strict_send',
  mint: (o) => o.type === 'payment' && o.asset_issuer === o.from,
};
/** Returns how many payments, moves, swaps or mints the chain has counted. */
export async function verify(chain, hashes, action = 'send') {
  const found = await Promise.all(
    hashes.map((h) => horizon(chain, `/transactions/${h}/operations?limit=${MAX_OPS}`)),
  );
  const lists = found.map((f) => f?._embedded.records ?? []);
  const all = lists.flat();
  const right = (o) =>
    o.transaction_successful && o.source_account === all[0].source_account && RIGHT[action](o);
  if (lists.some((l) => !l.length) || !all.every(right)) throw new Error('Transactions not found');
  return all.length;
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
