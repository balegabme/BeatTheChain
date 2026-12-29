// Runs the funded races of local-run.js and local-actions.js on a throwaway Hardhat chain.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { LOCAL } from '../../src/chains/list.js';
import { rpc } from '../../src/chains/rpc.js';
import { sleep } from '../../src/chains/util.js';

const START_TRIES = 60;
const hardhat = path.dirname(createRequire(import.meta.url).resolve('hardhat/package.json'));
const node = spawn(process.execPath, [path.join(hardhat, 'internal/cli/cli.js'), 'node'], {
  stdio: 'ignore',
});
process.on('exit', () => node.kill());

for (let i = 1; ; i++) {
  if (node.exitCode !== null) throw new Error('The Hardhat node stopped. Is port 8545 taken?');
  try {
    await rpc(LOCAL.rpc, 'eth_chainId', []);
    break;
  } catch (e) {
    if (i === START_TRIES) throw e;
    await sleep(500);
  }
}
await import('./local-run.js');
await import('./local-actions.js');
process.exit();
