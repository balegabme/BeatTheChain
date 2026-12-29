// Turns a block of any chain into marks: { number, at, count, full, marks: [kind, width, hash] }.
import { get } from './read.js';

/** Width 1 to 4 by how much work a transaction asks for, compared with the others in the sample. */
export function widths(work) {
  const s = [...work].sort((a, b) => a - b);
  const at = (q) => s[Math.floor((s.length - 1) * q)];
  const lines = [at(0.5), at(0.8), at(0.95)];
  return work.map((w) => 1 + lines.filter((l) => w > l).length);
}

/** One block for the close-up: { number, at, count, full, marks: [kind, width, hash] }. */
export function evmBlock(b) {
  const n = (h) => parseInt(h, 16);
  const txs = b.transactions;
  const w = widths(txs.map((t) => n(t.gas)));
  const limit = n(b.gasLimit);
  return {
    number: n(b.number),
    at: n(b.timestamp) * 1000,
    count: txs.length,
    full: limit < 1e15 ? n(b.gasUsed) / limit : null,
    marks: txs.map((t, i) => [t.to && t.input === '0x' ? 0 : 1, w[i], t.hash]),
  };
}
export const opMark = (t) => [
  t === 'payment' || t === 'create_account' ? 0 : 1,
  t === 'invoke_host_function' ? 3 : t.startsWith('path_payment') ? 2 : 1,
];
/** On Stellar one brick is one operation, because a transaction can hold a hundred payments. */
export async function ledger(horizon, l) {
  const marks = [];
  for (let cursor = ''; marks.length < 1000; ) {
    const {
      _embedded: { records },
    } = await get(`${horizon}/ledgers/${l.sequence}/operations?limit=200${cursor}`);
    marks.push(...records.map((o) => [...opMark(o.type), o.transaction_hash]));
    if (records.length < 200) break;
    cursor = `&cursor=${records.at(-1).paging_token}`;
  }
  return { number: l.sequence, at: Date.parse(l.closed_at), count: l.operation_count, full: null, marks };
}
/** Solana blocks also carry the votes of the validators. They are left out. */
export function solanaMarks(b, slot) {
  const own = b.transactions
    .map((t) => [t.transaction.accountKeys.map((a) => a.pubkey), t.transaction.signatures[0]])
    .filter(([k]) => !k.some((a) => a.startsWith('Vote111')));
  const w = widths(own.map(([k]) => k.length)); // the accounts it touches stand in for the work
  return {
    number: slot,
    at: b.blockTime * 1000,
    count: own.length,
    full: null,
    marks: own.map(([k, hash], i) => [
      k.length <= 4 && k.includes('11111111111111111111111111111111') ? 0 : 1,
      w[i],
      hash,
    ]),
  };
}
