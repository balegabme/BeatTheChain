// Real traffic for the picture: what the main network of each chain carried a moment ago.
// The run itself stays on testnet, where hardly anyone else is around.
import { evmBlock, ledger, opMark, solanaMarks, widths } from './blocks.js';
import { MAIN } from './networks.js';
import { call, get } from './read.js';

const KEEP_MS = 10 * 60_000;
const MOST = 160; // marks a second the picture can carry

/** The block with the middle count, so the example is neither an empty nor a crowded one. */
const typical = (list) =>
  [...list].sort((a, b) => a.transactions.length - b.transactions.length)[list.length >> 1];
async function evm({ rpc }) {
  const head = parseInt(await call(rpc, 'eth_blockNumber', []), 16) - 2;
  const hex = (n) => `0x${n.toString(16)}`;
  const read = (from, n) =>
    Promise.all(
      Array.from({ length: n }, (_, i) => call(rpc, 'eth_getBlockByNumber', [hex(head - from - i), true])),
    );
  const [old, blocks] = await Promise.all([
    call(rpc, 'eth_getBlockByNumber', [hex(head - 200), false]),
    read(0, 4),
  ]);
  if (blocks.reduce((n, b) => n + b.transactions.length, 0) < 12) blocks.push(...(await read(4, 20))); // a quiet chain needs a longer look
  const txs = blocks.flatMap((b) => b.transactions);
  const seconds = (parseInt(blocks[0].timestamp, 16) - parseInt(old.timestamp, 16)) / 200;
  const w = widths(txs.map((t) => parseInt(t.gas, 16)));
  return {
    rate: txs.length / blocks.length / seconds,
    marks: txs.map((t, i) => [t.to && t.input === '0x' ? 0 : 1, w[i]]),
    block: evmBlock(typical(blocks)),
  };
}
async function stellar({ horizon }) {
  const {
    _embedded: { records },
  } = await get(`${horizon}/ledgers?order=desc&limit=20`);
  const seconds = (Date.parse(records[0].closed_at) - Date.parse(records.at(-1).closed_at)) / 1000;
  const lists = await Promise.all(
    records.slice(0, 4).map((l) => get(`${horizon}/ledgers/${l.sequence}/operations?limit=200`)),
  );
  const ops = lists.flatMap((l) => l._embedded.records.map((o) => o.type));
  return {
    rate: records.slice(0, -1).reduce((n, l) => n + l.operation_count, 0) / seconds,
    marks: ops.map(opMark),
    block: await ledger(horizon, records[1]),
  };
}
async function solana({ svm }) {
  const [[s], head] = await Promise.all([
    call(svm, 'getRecentPerformanceSamples', [1]),
    call(svm, 'getSlot', [{ commitment: 'finalized' }]),
  ]);
  const [slot] = await call(svm, 'getBlocksWithLimit', [head - 12, 1]); // some slots have no block
  const block = solanaMarks(
    await call(svm, 'getBlock', [
      slot,
      { transactionDetails: 'accounts', maxSupportedTransactionVersion: 1, rewards: false },
    ]),
    slot,
  );
  return {
    rate: s.numNonVoteTransactions / s.samplePeriodSecs,
    marks: block.marks.map(([kind, w]) => [kind, w]),
    block,
  };
}

const saved = new Map();
/** { rate, per, marks, block }: `block` is one recent block of the main network, the rest feeds the moving picture: marks a second, how many transactions one mark stands for, and a sample of [kind, width]. Kind 0 is a plain payment. */
export function traffic(id) {
  const net = MAIN[id];
  const old = saved.get(id);
  if (!net) return Promise.resolve(null);
  if (old && Date.now() - old.at < KEEP_MS) return old.data;
  const data = (net.svm ? solana : net.horizon ? stellar : evm)(net)
    .then(({ rate, marks, block }) => {
      if (!marks.length || !(rate > 0)) throw new Error('No traffic');
      const per = Math.max(1, Math.ceil(rate / MOST));
      return {
        rate: rate / per,
        per,
        marks: marks.slice(0, 900),
        block: { ...block, marks: block.marks.slice(0, 1500).map(([kind, w]) => [kind, w]) },
      };
    })
    .catch(() => {
      if (old) return old.data;
      saved.delete(id);
      return null; // the page then shows only your own payments
    });
  if (old) {
    // The page gets the old answer right away, and the next one gets the new.
    saved.set(id, { at: Date.now(), data: old.data });
    data.then((fresh) => saved.set(id, { at: Date.now(), data: Promise.resolve(fresh) }));
    return old.data;
  }
  saved.set(id, { at: Date.now(), data });
  return data;
}
