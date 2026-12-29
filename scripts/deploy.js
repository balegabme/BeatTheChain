// npm run deploy -- [names]   puts the game, swap and mint contract on each EVM testnet, a swap pool on Solana devnet,
// and on Stellar testnet an account that takes the hits and issues GOLD, plus an XLM/GOLD pool.
// Paid by the app faucet. The EVM address is the same everywhere, and a chain that already has it is skipped.
import fs from 'node:fs';
import path from 'node:path';
import { concat, createPublicClient, formatUnits, getContractAddress, http, keccak256, zeroHash } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { CHAINS } from '../src/chains.js';
import { rpc } from '../src/common.js';
import * as known from '../src/deployed.js';
import * as evm from '../src/evm.js';
import * as stellar from '../src/stellar.js';
import * as svm from '../src/svm.js';
import { TOKEN_OP } from '../src/svm.js';
import * as x from '../src/xdr.js';
import { faucetKeys } from '../server/faucet.js';

const root = path.join(import.meta.dirname, '..');
export const FACTORY = '0x4e59b44847b379578588920cA78FbF26c0B4956C'; // the usual shared CREATE2 deployer
export const code = JSON.parse(
  fs.readFileSync(path.join(root, 'artifacts/contracts/Arena.sol/Arena.json'), 'utf8'),
).bytecode;
export const arena = getContractAddress({ opcode: 'CREATE2', from: FACTORY, salt: zeroHash, bytecode: code });
export const initData = concat([zeroHash, code]);

/** What src/deployed.js holds. Each chain updates its own part, so one run can deploy to several. */
const deployed = { ...known };
function write(part) {
  const { ARENA, XLM, SOL } = Object.assign(deployed, part);
  fs.writeFileSync(
    path.join(root, 'src/deployed.js'),
    `// Written by scripts/deploy.js.\nexport const ARENA = '${ARENA}';\nexport const XLM = ${JSON.stringify(XLM)};\nexport const SOL = ${JSON.stringify(SOL, null, 2)};\n`,
  );
}

async function deployEvm(chain, key) {
  const c = createPublicClient({ transport: http(chain.rpc) });
  const account = privateKeyToAccount(key);
  const has = async () => (await c.getCode({ address: arena }))?.length > 2;
  if (await has()) return 'already there';
  const est = await c.estimateGas({ account: account.address, to: FACTORY, data: initData });
  const gas = (est * BigInt(chain.gasPad ?? 115)) / 100n;
  const gasPrice = ((await c.getGasPrice()) * 3n) / 2n;
  const nonce = await c.getTransactionCount({ address: account.address });
  const before = await evm.balance(chain, account.address);
  const raw = await account.signTransaction({
    type: 'legacy',
    chainId: chain.id,
    nonce,
    gas,
    gasPrice,
    to: FACTORY,
    data: initData,
  });
  await evm.confirm(chain, { raw, hash: keccak256(raw), from: account.address, nonce }, { sync: true });
  for (let i = 0; i < 10 && !(await has()); i++) await new Promise((r) => setTimeout(r, 1000));
  if (!(await has())) throw new Error('No code at the address');
  return `deployed, gas ${est}, cost ${formatUnits(before - (await evm.balance(chain, account.address)), 18)} ${chain.symbol}`;
}

async function deploySol(chain, key) {
  const {
    SYSTEM,
    TOKEN,
    WSOL,
    SWAP,
    address,
    bytes,
    ix,
    openToken,
    pay,
    programAddress,
    submit,
    tokenAccount,
    unb58,
  } = svm;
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
  const before = await svm.balance(chain, me);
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
  write({ SOL: info });
  return `pool ${P}, cost ${formatUnits(before - (await svm.balance(chain, me)), 9)} SOL`;
}

async function deployStellar(chain, key) {
  const me = stellar.address(key);
  const arenaKey = stellar.childKey(key, 'arena');
  const issuer = stellar.address(arenaKey);
  for (const a of [me, issuer]) if (!(await stellar.balance(chain, a))) await stellar.friendbot(chain, a);
  const gold = { code: 'GOLD', issuer };
  const coins = 10_000_000n;
  const amount = 4000n * coins;
  const hash = await stellar.submit(
    chain,
    [key, arenaKey],
    [
      x.trust(gold, 100n * amount)(),
      x.trustPool(gold, 100n * amount)(),
      x.payment(me, amount, gold)(issuer),
      x.deposit(gold, amount, amount)(),
    ],
  );
  write({ XLM: { arena: issuer } });
  return `account ${issuer}, pool opened in ${hash}`;
}
/** Test networks get reset now and then, so this asks the chain itself. */
const exists = {
  svm: async (c) => deployed.SOL.pool && (await rpc(c.rpc, 'getAccountInfo', [deployed.SOL.pool])).value,
  xlm: async (c) => deployed.XLM.arena && (await stellar.balance(c, deployed.XLM.arena)),
};
async function deployOne(c, keys) {
  if (c.svm) return (await exists.svm(c)) ? 'already there' : deploySol(c, keys.svm);
  if (c.xlm) return (await exists.xlm(c)) ? 'already there' : deployStellar(c, keys.xlm);
  return deployEvm(c, keys.evm);
}

if (process.argv[1] === import.meta.filename) {
  const names = process.argv.slice(2).map((s) => s.toLowerCase());
  const keys = faucetKeys();
  write({ ARENA: arena });
  console.log('Arena address', arena);
  for (const c of CHAINS) {
    if (names.length && !names.includes(c.name.toLowerCase())) continue;
    try {
      console.log(c.name.padEnd(9), await deployOne(c, keys));
    } catch (e) {
      process.exitCode = 1;
      console.log(c.name.padEnd(9), 'FAILED', (e.shortMessage || e.message).slice(0, 300));
    }
  }
}
