// Solana. Only a few instructions are needed, so the transactions are built by hand.
import { ed25519 } from '@noble/curves/ed25519.js';
import { hexToBytes, sha256 } from 'viem';
import { SOL } from './deployed.js';
import { GIVE_UP_MS, b64, maxTx, rpc, sleep } from './common.js';

const ABC = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function b58(bytes) {
  let n = 0n;
  let s = '';
  for (const b of bytes) n = n * 256n + BigInt(b);
  for (; n > 0n; n /= 58n) s = ABC[Number(n % 58n)] + s;
  for (const b of bytes) {
    if (b) break;
    s = '1' + s;
  }
  return s;
}
export function unb58(s) {
  let n = 0n;
  for (const c of s) {
    const i = ABC.indexOf(c);
    if (i < 0) throw new Error('Bad address');
    n = n * 58n + BigInt(i);
  }
  const out = [];
  for (; n > 0n; n /= 256n) out.unshift(Number(n % 256n));
  for (const c of s) {
    if (c !== '1') break;
    out.unshift(0);
  }
  return new Uint8Array(out);
}

export const address = (key) => b58(ed25519.getPublicKey(hexToBytes(key)));
export const isAddress = (a) => {
  try {
    return unb58(a).length === 32;
  } catch {
    return false;
  }
};
export const isHash = (h) => {
  try {
    return typeof h === 'string' && h.length < 100 && unb58(h).length === 64;
  } catch {
    return false;
  }
};
export const balance = async (chain, a) =>
  BigInt((await rpc(chain.rpc, 'getBalance', [a, { commitment: 'confirmed' }])).value);

const FEE = 5000n; // lamports per signature
const rentMin = async (chain) => BigInt(await rpc(chain.rpc, 'getMinimumBalanceForRentExemption', [0]));
const blockhash = async (chain) =>
  (await rpc(chain.rpc, 'getLatestBlockhash', [{ commitment: 'confirmed' }])).value.blockhash;

const tokenRent = async (chain) => BigInt(await rpc(chain.rpc, 'getMinimumBalanceForRentExemption', [165]));

export async function quote(chain, _address, action = 'send') {
  const n = maxTx(chain);
  const fee = BigInt(chain.feeWei ?? 0);
  // The wallet must keep a small minimum balance while it is in use. It comes back with the leftovers.
  let network = BigInt(n + 2) * FEE + (await rentMin(chain));
  // Two token accounts, some wrapped SOL to trade, and the transactions that open and close them. Closing returns the deposit.
  if (action !== 'send') network += 2n * (await tokenRent(chain)) + WRAP + 2n * FEE;
  return { n, fee, network, total: network + fee, enough: network + fee };
}

export const SYSTEM = '11111111111111111111111111111111';
export const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export const WSOL = 'So11111111111111111111111111111111111111112';
export const SWAP = 'SwapsVeCiPHMUAtzQWZw7RjsKjgCjhwU55QGu4U1Szw';
const ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const MEMO = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const WRAP = 200_000n;
const TRADE = 10_000n; // lamports
const MOVE_COST = 100_000n; // 0.1 GOLD

/** Instruction data: numbers become bytes, bigints become 8 bytes. */
export const bytes = (...parts) =>
  new Uint8Array(
    parts.flatMap((p) => {
      if (typeof p === 'number') return [p];
      if (typeof p !== 'bigint') return [...p];
      const v = new DataView(new ArrayBuffer(8));
      v.setBigUint64(0, p, true);
      return [...new Uint8Array(v.buffer)];
    }),
  );
/** Accounts are written as 'address', with 'w' for writable and 's' for signer: ['abc', 'ws']. */
export const ix = (program, accounts, data) => ({
  program,
  accounts: accounts.map((a) => (Array.isArray(a) ? a : [a, ''])),
  data,
});

/** Builds and signs a transaction. The first key pays. */
export function build(keys, instructions, hash) {
  const payer = address(keys[0]);
  const all = new Map([[payer, { s: true, w: true }]]);
  const add = (a, f) => {
    const x = all.get(a) ?? { s: false, w: false };
    all.set(a, { s: x.s || f.includes('s'), w: x.w || f.includes('w') });
  };
  for (const i of instructions) i.accounts.forEach(([a, f]) => add(a, f));
  for (const i of instructions) add(i.program, '');
  const rank = (x) => (x.s ? 0 : 2) + (x.w ? 0 : 1);
  const list = [...all].sort((a, b) => rank(a[1]) - rank(b[1]));
  const at = new Map(list.map(([a], i) => [a, i]));
  const signers = list.filter(([, x]) => x.s);
  const len = (n) => (n < 128 ? [n] : [(n & 127) | 128, n >> 7]);
  const msg = new Uint8Array([
    signers.length,
    signers.filter(([, x]) => !x.w).length,
    list.filter(([, x]) => !x.s && !x.w).length,
    ...len(list.length),
    ...list.flatMap(([a]) => [...unb58(a)]),
    ...unb58(hash),
    ...len(instructions.length),
    ...instructions.flatMap((i) => [
      at.get(i.program),
      ...len(i.accounts.length),
      ...i.accounts.map(([a]) => at.get(a)),
      ...len(i.data.length),
      ...i.data,
    ]),
  ]);
  const byAddress = new Map(keys.map((k) => [address(k), k]));
  const sigs = signers.map(([a]) => ed25519.sign(msg, hexToBytes(byAddress.get(a))));
  return {
    raw: b64(new Uint8Array([sigs.length, ...sigs.flatMap((s) => [...s]), ...msg])),
    hash: b58(sigs[0]),
  };
}

export const pay = (from, to, lamports) =>
  ix(
    SYSTEM,
    [
      [from, 'ws'],
      [to, 'w'],
    ],
    bytes(2, 0, 0, 0, lamports),
  );
export function transfer(key, to, lamports, hash) {
  return build([key], [pay(address(key), to, lamports)], hash);
}

/** An address a program controls: the first hash that is not a real public key. */
export function programAddress(seeds, program) {
  for (let bump = 255; ; bump--) {
    const h = sha256(
      new Uint8Array([
        ...seeds.flatMap((s) => [...s]),
        bump,
        ...unb58(program),
        ...new TextEncoder().encode('ProgramDerivedAddress'),
      ]),
      'bytes',
    );
    try {
      ed25519.Point.fromBytes(h);
    } catch {
      return { address: b58(h), bump };
    }
  }
}
export const tokenAccount = (owner, mint) =>
  programAddress([unb58(owner), unb58(TOKEN), unb58(mint)], ATA).address;
export const openToken = (payer, owner, mint) =>
  ix(ATA, [[payer, 'ws'], [tokenAccount(owner, mint), 'w'], owner, mint, SYSTEM, TOKEN], bytes(1));
/** The first byte of an instruction for the token program says what to do. */
export const TOKEN_OP = { transfer: 3, mintTo: 7, burn: 8, close: 9, syncNative: 17, openAccount: 18 };
const wrap = (me, lamports) => [
  pay(me, tokenAccount(me, WSOL), lamports),
  ix(TOKEN, [[tokenAccount(me, WSOL), 'w']], bytes(TOKEN_OP.syncNative)),
];

/** One trade in our SPL Token Swap pool. */
export function trade(me, solIn, amount) {
  const mine = [tokenAccount(me, WSOL), tokenAccount(me, SOL.gold)];
  const pool = [SOL.solVault, SOL.goldVault];
  if (!solIn) {
    mine.reverse();
    pool.reverse();
  }
  return ix(
    SWAP,
    [
      SOL.pool,
      SOL.authority,
      [me, 's'],
      [mine[0], 'w'],
      [pool[0], 'w'],
      [pool[1], 'w'],
      [mine[1], 'w'],
      [SOL.lpMint, 'w'],
      [SOL.feeAccount, 'w'],
      TOKEN,
    ],
    bytes(1, amount, 1n),
  );
}
/** A paid move: spends 0.1 GOLD and writes the move down. */
const move = (me, i) => [
  ix(
    TOKEN,
    [
      [tokenAccount(me, SOL.gold), 'w'],
      [SOL.treasury, 'w'],
      [me, 's'],
    ],
    bytes(TOKEN_OP.transfer, MOVE_COST),
  ),
  ix(MEMO, [], new TextEncoder().encode(`Beat the chain: move ${i + 1}, hit the monster`)),
];

/** The wallet's token balances: null means the account does not exist. */
async function tokens(chain, me) {
  const r = await rpc(chain.rpc, 'getMultipleAccounts', [
    [WSOL, SOL.gold].map((m) => tokenAccount(me, m)),
    { encoding: 'jsonParsed', commitment: 'confirmed' },
  ]);
  const [sol, gold] = r.value.map((a) => (a ? BigInt(a.data.parsed.info.tokenAmount.amount) : null));
  return { sol, gold };
}
const amountOf = async (chain, a) =>
  BigInt((await rpc(chain.rpc, 'getTokenAccountBalance', [a, { commitment: 'confirmed' }])).value.amount);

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

/** Listens for confirmations over a websocket: public RPCs limit polling hard. */
function listen(chain) {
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
      if (m.method === 'signatureNotification') subs.get(m.params.subscription)?.(m.params.result.value.err);
      else if (waiting.has(m.id) && m.result !== undefined) {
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

/** Resolves when the network marks the transaction as "confirmed". */
export async function confirm(chain, { raw, hash }, mode) {
  mode.socket ??= listen(chain);
  await mode.socket.ready;
  let done = false;
  let failed = null;
  let wake;
  const hit = (err) => {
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
      sleep(700),
    ]);
    if (done) break;
    try {
      const st = (await rpc(chain.rpc, 'getSignatureStatuses', [[hash]])).value[0];
      if (st && (st.err || st.confirmationStatus !== 'processed')) hit(st.err);
      else if (!st && i % 3 === 0)
        await hand().catch((e) => {
          lastError = e;
        });
    } catch {
      /* limited, the socket still listens */
    }
  }
  if (!done) throw new Error(lastError?.message || 'No confirmation after 60 seconds');
  if (failed) throw new Error('A transaction failed on the chain');
}

export async function prepare(chain, key, q, mode, action = 'send') {
  const me = address(key);
  let make = (i) => [pay(me, me, BigInt(i + 1))]; // The amount differs each time, because identical transactions count as one.
  if (action !== 'send') {
    const has = await tokens(chain, me);
    const short = action === 'game' && (has.gold ?? 0n) < MOVE_COST * BigInt(q.n);
    const top = (has.sol ?? 0n) < WRAP / 2n;
    if (has.sol === null || has.gold === null || top || short) {
      mode.setup = await submit(
        chain,
        [key],
        [
          openToken(me, me, WSOL),
          openToken(me, me, SOL.gold),
          ...(top ? wrap(me, WRAP - (has.sol ?? 0n)) : []),
          ...(short ? [trade(me, true, TRADE)] : []),
        ],
      );
    }
    if (action === 'game') make = (i) => move(me, i);
    else {
      const [sol, gold] = await Promise.all([amountOf(chain, SOL.solVault), amountOf(chain, SOL.goldVault)]);
      // Back and forth. Selling a little less than was bought keeps the wallet from running out.
      const bought = (((gold * TRADE) / (sol + TRADE)) * 97n) / 100n;
      make = (i) => [trade(me, i % 2 === 0, (i % 2 === 0 ? TRADE : bought) - BigInt(i))];
    }
  }
  mode.socket = listen(chain);
  await mode.socket.ready;
  const hash = await blockhash(chain);
  return Array.from({ length: q.n }, (_, i) => build([key], make(i), hash));
}

export async function send(chain, key, to, value) {
  const me = address(key);
  if (value === null) {
    // Closing the token accounts returns their deposit. GOLD is worthless, so it is burned.
    const has = await tokens(chain, me);
    const close = (mint) =>
      ix(
        TOKEN,
        [
          [tokenAccount(me, mint), 'w'],
          [me, 'w'],
          [me, 's'],
        ],
        bytes(TOKEN_OP.close),
      );
    const list = [
      ...(has.gold
        ? [
            ix(
              TOKEN,
              [
                [tokenAccount(me, SOL.gold), 'w'],
                [SOL.gold, 'w'],
                [me, 's'],
              ],
              bytes(TOKEN_OP.burn, has.gold),
            ),
          ]
        : []),
      ...(has.gold !== null ? [close(SOL.gold)] : []),
      ...(has.sol !== null ? [close(WSOL)] : []),
    ];
    if (list.length) await submit(chain, [key], list);
    value = (await balance(chain, me)) - FEE;
  }
  if (value <= 0n) return { sent: 0n };
  return { sent: value, hash: await submit(chain, [key], [pay(me, to, value)]) };
}

export async function verify(chain, hashes, action = 'send') {
  const txs = await Promise.all(
    hashes.map((h) =>
      rpc(chain.rpc, 'getTransaction', [
        h,
        { commitment: 'confirmed', encoding: 'json', maxSupportedTransactionVersion: 0 },
      ]),
    ),
  );
  const keys = (t) => t.transaction.message.accountKeys;
  const payer = txs[0] && keys(txs[0])[0];
  const right = (k) =>
    action === 'swap'
      ? k.includes(SWAP) && k.includes(SOL.pool)
      : action === 'game'
        ? k.includes(MEMO) && k.includes(SOL.treasury)
        : k.length === 2;
  if (txs.some((t) => !t || t.meta.err || keys(t)[0] !== payer || !right(keys(t))))
    throw new Error('Transactions not found');
}

export async function blockMs(chain) {
  const s = await rpc(chain.rpc, 'getRecentPerformanceSamples', [5]);
  return (s.reduce((a, x) => a + x.samplePeriodSecs, 0) * 1000) / s.reduce((a, x) => a + x.numSlots, 0);
}
