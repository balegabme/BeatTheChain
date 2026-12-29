// npm run faucet            what the app faucet holds on each testnet, and where to claim
// npm run faucet -- bridge [names]  moves part of the Sepolia ETH to Base, Optimism and Arbitrum
import { formatUnits, parseEther } from 'viem';
import { CHAINS } from '../src/chains/list.js';
import { makeFaucet } from '../src/server/faucet.js';
import { balance, send } from '../src/chains/engine.js';

const faucet = makeFaucet(CHAINS);
const show = async () => {
  for (const c of CHAINS) {
    const s = await faucet.status(c);
    const b = await balance(c, s.address).catch(() => null);
    console.log(
      `${c.name.padEnd(9)} ${b === null ? 'no answer' : `${formatUnits(b, c.decimals ?? 18)} ${c.symbol}`}${s.ready ? `, about ${s.races} races` : ''}`,
    );
    if (!b) console.log(`          claim at ${c.claim} for ${s.address}`);
  }
};
if (process.argv[2] === 'bridge') {
  const l1 = CHAINS.find((c) => c.id === 11155111);
  const key = faucet.keyFor(l1);
  const targets = [
    ['Base', '0xfd0Bf71F60660E2f608ed56e1659C450eB113120'],
    ['Optimism', '0xFBb0621E0B23b5478B630BD55a5f21f67730B0F1'],
    ['Arbitrum', '0xaAe29B0366299461418F5324a79Afc425BE5ae21', '0x439370b1'], // depositEth()
  ];
  const have = await balance(l1, (await faucet.status(l1)).address);
  const each = have / 5n < parseEther('0.01') ? have / 5n : parseEther('0.01');
  if (have < parseEther('0.002')) {
    console.log('Needs at least 0.002 Sepolia ETH first.');
    process.exit(1);
  }
  const only = process.argv.slice(3).map((s) => s.toLowerCase());
  for (const [name, to, data] of targets) {
    if (only.length && !only.includes(name.toLowerCase())) continue;
    const r = await send(l1, key, to, each, data);
    console.log(`${name}: sent ${formatUnits(each, 18)} ETH, ${r.hash}`);
  }
  console.log('It arrives in a few minutes, up to about 20 on Arbitrum.');
} else await show();
