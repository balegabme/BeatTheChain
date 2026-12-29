// The instructions we use: transfers, token accounts, the swap pool and memos.
import { sha256 } from 'viem';
import { ed25519 } from '@noble/curves/ed25519.js';
import { b58, unb58 } from './address.js';
import { bytes, ix } from './transaction.js';
import { SOL } from '../deployed.js';

export const SYSTEM = '11111111111111111111111111111111';
export const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export const WSOL = 'So11111111111111111111111111111111111111112';
export const SWAP = 'SwapsVeCiPHMUAtzQWZw7RjsKjgCjhwU55QGu4U1Szw';
const ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
export const MEMO = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
export const MOVE_COST = 100_000n; // 0.1 GOLD

export const pay = (from, to, lamports) =>
  ix(
    SYSTEM,
    [
      [from, 'ws'],
      [to, 'w'],
    ],
    bytes(2, 0, 0, 0, lamports),
  );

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
export const wrap = (me, lamports) => [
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
export const move = (me, i) => [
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
/** Closing a token account returns its deposit. */
export const closeToken = (me, mint) =>
  ix(
    TOKEN,
    [
      [tokenAccount(me, mint), 'w'],
      [me, 'w'],
      [me, 's'],
    ],
    bytes(TOKEN_OP.close),
  );
export const burn = (me, mint, amount) =>
  ix(
    TOKEN,
    [
      [tokenAccount(me, mint), 'w'],
      [mint, 'w'],
      [me, 's'],
    ],
    bytes(TOKEN_OP.burn, amount),
  );
