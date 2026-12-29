// Real traffic for the picture: what the main network of each chain carried a moment ago.
// The run itself stays on testnet, where hardly anyone else is around.
export const MAIN = {
  900003: { horizon: 'https://horizon.stellar.org' },
  900002: { svm: 'https://api.mainnet-beta.solana.com' },
  11155931: { rpc: 'https://rpc.risechain.com' },
  84532: { rpc: 'https://mainnet.base.org' },
  10143: { rpc: 'https://rpc.monad.xyz' },
  6343: { rpc: 'https://mainnet.megaeth.com/rpc' },
  421614: { rpc: 'https://arb1.arbitrum.io/rpc' },
  11155420: { rpc: 'https://mainnet.optimism.io' },
  11155111: { rpc: 'https://ethereum-rpc.publicnode.com' },
  1328: { rpc: 'https://evm-rpc.sei-apis.com' },
  43113: { rpc: 'https://api.avax.network/ext/bc/C/rpc' },
  97: { rpc: 'https://bsc-rpc.publicnode.com' },
  80002: { rpc: 'https://polygon-bor-rpc.publicnode.com' },
  1301: { rpc: 'https://mainnet.unichain.org' },
  50312: { rpc: 'https://api.infra.mainnet.somnia.network' },
  80069: { rpc: 'https://rpc.berachain.com' },
  59141: { rpc: 'https://rpc.linea.build' },
};
const KEEP_MS = 10 * 60_000;
const MOST = 160; // marks a second the picture can carry
export const get = async (url, body) => {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(12_000),
    ...(body && {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
};
export const call = async (url, method, params) => {
  const j = await get(url, { jsonrpc: '2.0', id: 1, method, params });
  if (j.error || j.result == null) throw new Error(j.error?.message ?? 'Empty answer');
  return j.result;
};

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
const opMark = (t) => [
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
  saved.set(id, { at: Date.now(), data });
  return data;
}
