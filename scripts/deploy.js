// npm run deploy -- [names]   puts the game, swap and mint contract on each EVM testnet, a swap pool on Solana devnet,
// and on Stellar testnet an account that takes the hits and issues GOLD, plus an XLM/GOLD pool.
// Paid by the app faucet. The EVM address is the same everywhere, and a chain that already has it is skipped.
import { CHAINS } from '../src/chains/list.js';
import { rpc } from '../src/chains/rpc.js';
import { balance } from '../src/chains/stellar/account.js';
import { faucetKeys } from '../src/server/faucet.js';
import { arena, deployEvm } from './deploy/evm.js';
import { deployed, save } from './deploy/save.js';
import { deploySol } from './deploy/solana.js';
import { deployStellar } from './deploy/stellar.js';

/** Test networks get reset now and then, so this asks the chain itself. */
const exists = {
  svm: async (c) => deployed.SOL.pool && (await rpc(c.rpc, 'getAccountInfo', [deployed.SOL.pool])).value,
  xlm: async (c) => deployed.XLM.arena && (await balance(c, deployed.XLM.arena)),
};
async function deployOne(c, keys) {
  if (c.svm) return (await exists.svm(c)) ? 'already there' : deploySol(c, keys.svm);
  if (c.xlm) return (await exists.xlm(c)) ? 'already there' : deployStellar(c, keys.xlm);
  return deployEvm(c, keys.evm);
}

const names = process.argv.slice(2).map((s) => s.toLowerCase());
const keys = faucetKeys();
save({ ARENA: arena });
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
