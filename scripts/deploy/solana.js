// Opens a swap pool on Solana devnet, with GOLD as our test token.
import fs from 'node:fs';
import path from 'node:path';
import { formatUnits } from 'viem';
import { generatePrivateKey } from 'viem/accounts';
import { rpc } from '../../src/chains/rpc.js';
import { address, unb58 } from '../../src/chains/solana/address.js';
import { submit } from '../../src/chains/solana/confirm.js';
import {
  SWAP,
  SYSTEM,
  TOKEN,
  TOKEN_OP,
  WSOL,
  openToken,
  pay,
  programAddress,
  tokenAccount,
} from '../../src/chains/solana/programs.js';
import { balance } from '../../src/chains/solana/solana.js';
import { bytes, ix } from '../../src/chains/solana/transaction.js';
import { root, save } from './save.js';

export async function deploySol(chain, key) {
  const me = address(key);
  const rent = async (n) => BigInt(await rpc(chain.rpc, 'getMinimumBalanceForRentExemption', [n]));
  // Saved, so a run that stops halfway can be repeated without paying twice.
  const file = path.join(root, 'data', 'solana-pool-keys.json');
  if (!fs.existsSync(file))
    fs.writeFileSync(
      file,
      JSON.stringify({
        pool: generatePrivateKey(),
        gold: generatePrivateKey(),
        lp: generatePrivateKey(),
        feeAcc: generatePrivateKey(),
      }),
      { flag: 'wx', mode: 0o600 },
    );
  const { pool, gold, lp, feeAcc } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const missing = async (a) =>
    !(await rpc(chain.rpc, 'getAccountInfo', [a, { encoding: 'base64', commitment: 'confirmed' }])).value;
  const [P, G, L, F] = [pool, gold, lp, feeAcc].map(address);
  const { address: authority } = programAddress([unb58(P)], SWAP);
  const [mintRent, accRent, poolRent] = await Promise.all([rent(82), rent(165), rent(324)]);
  const create = (a, lamports, size, owner) =>
    ix(
      SYSTEM,
      [
        [me, 'ws'],
        [a, 'ws'],
      ],
      bytes(0, 0, 0, 0, lamports, BigInt(size), unb58(owner)),
    );
  const initMint = (m, decimals, auth) => ix(TOKEN, [[m, 'w']], bytes(20, decimals, unb58(auth), 0));
  const before = await balance(chain, me);
  const solVault = tokenAccount(authority, WSOL);
  const goldVault = tokenAccount(authority, G);
  const treasury = tokenAccount(me, G);
  const SOL_IN = 5_000_000n;
  const GOLD_IN = 5_000_000_000n; // 0.005 SOL and 5000 GOLD
  if (await missing(G))
    await submit(
      chain,
      [key, gold, lp],
      [
        create(G, mintRent, 82, TOKEN),
        initMint(G, 6, me),
        create(L, mintRent, 82, TOKEN),
        initMint(L, 6, authority),
      ],
    );
  await submit(
    chain,
    [key],
    [openToken(me, authority, WSOL), openToken(me, authority, G), openToken(me, me, G)],
  );
  if (await missing(F))
    await submit(
      chain,
      [key, feeAcc],
      [
        pay(me, solVault, SOL_IN),
        ix(TOKEN, [[solVault, 'w']], bytes(TOKEN_OP.syncNative)),
        ix(
          TOKEN,
          [
            [G, 'w'],
            [goldVault, 'w'],
            [me, 's'],
          ],
          bytes(TOKEN_OP.mintTo, GOLD_IN),
        ),
        create(F, accRent, 165, TOKEN),
        ix(TOKEN, [[F, 'w'], L], bytes(TOKEN_OP.openAccount, unb58(me))),
      ],
    );
  // 0.25% for the pool and 0.05% for its owner.
  const fees = [25n, 10_000n, 5n, 10_000n, 0n, 0n, 20n, 100n];
  await submit(
    chain,
    [key, pool],
    [
      create(P, poolRent, 324, SWAP),
      ix(
        SWAP,
        [[P, 'ws'], authority, solVault, goldVault, [L, 'w'], F, [F, 'w'], TOKEN],
        bytes(0, ...fees, 0, new Uint8Array(32)),
      ),
    ],
  );
  const info = { pool: P, authority, gold: G, lpMint: L, feeAccount: F, solVault, goldVault, treasury };
  save({ SOL: info });
  return `pool ${P}, cost ${formatUnits(before - (await balance(chain, me)), 9)} SOL`;
}
