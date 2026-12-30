// npm run race -- rise solana swap   funded races on real testnets, paid by the app faucet and refunded to it.
// Without names it runs every chain the faucet can pay for. Actions: send (default), game, swap, mint.
// --save also stores the result in the running app, on port 4180 or the one in PORT.
import { formatUnits } from 'viem';
import { generatePrivateKey } from 'viem/accounts';
import { actionOf, can } from '../src/chains/actions.js';
import { CHAINS } from '../src/chains/list.js';
import { packs } from '../src/chains/util.js';
import { makeFaucet } from '../src/server/faucet.js';
import {
  LAST_HIT_MS,
  addressOf,
  balance,
  chase,
  prepare,
  quote,
  race,
  runMs,
  settle,
  sleep,
  startOf,
  verify,
} from '../src/chains/engine.js';

const args = process.argv.slice(2).map((s) => s.toLowerCase());
const store = args.includes('--save');
const action = args.find(actionOf) ?? 'send';
const names = args.filter((a) => !actionOf(a) && a !== '--save');
const faucet = makeFaucet(CHAINS);
let failures = 0;

/** Stands in for a player: 8 hits a second. The saved result is marked as a script. */
async function startRace(chain, ready) {
  await sleep(startOf(ready.mode, performance.now()) - performance.now());
  const hits = [];
  const start = performance.now();
  const timer = setInterval(() => {
    const t = performance.now() - start;
    if (t < LAST_HIT_MS) hits.push(t);
    else clearInterval(timer);
  }, 125);
  return chase(chain, ready, hits);
}
async function save(chain, out) {
  const { waits, hashes, medianMs } = out;
  const r = await fetch(`http://localhost:${process.env.PORT ?? 4180}/api/results`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chainId: chain.id, action, waits, hashes, medianMs, taps: 0, script: true }),
  });
  const { error } = await r.json();
  if (error) throw new Error(`Not saved: ${error}`);
}

function report(chain, out, cost, refunded) {
  const parts = [
    `${action} wait ${Math.round(out.medianMs)} ms`,
    `${out.confirmed} confirmed in ${runMs(chain) / 1000} s`,
    `cost ${formatUnits(cost, chain.decimals ?? 18)} ${chain.symbol}${refunded ? ', rest refunded' : ''}`,
  ];
  if (out.landed)
    parts.push(`${out.landed} scripted ${actionOf(action).many} in ${out.hashes.length} transactions`);
  if (out.error) parts.push(`ERROR ${out.error}`);
  return parts.join(', ');
}

/** One funded run. Returns the line to print. */
async function runOn(chain) {
  const { address: bank, ready: funded } = await faucet.status(chain, action);
  // MegaETH asks apps not to run a faucet, so there the claimed coins race directly.
  const direct = chain.ownFaucet === false;
  const before = await balance(chain, bank);
  if (!before || (!direct && !funded)) return 'skipped, no test coins';
  const key = direct ? faucet.keyFor(chain) : generatePrivateKey();
  const me = addressOf(chain, key);
  if (!direct) await faucet.drip(chain.id, me, 'script', action);
  const txs = await prepare(chain, key, await quote(chain, me, action), action);
  const out = await (packs(chain) ? startRace(chain, txs) : race(chain, txs));
  if (!direct) await settle(chain, key, bank, true);
  if (out.hashes.length) await verify(chain, [out.hashes[0], out.hashes.at(-1)], action);
  if (store && !out.error) await save(chain, out);
  if (out.error) failures++;
  const line = report(chain, out, before - (await balance(chain, bank)), !direct);
  return chain.xlm ? `${line}\n${' '.repeat(10)}${out.hashes[0]}` : line;
}

const wanted = (chain) => (!names.length || names.includes(chain.name.toLowerCase())) && can(chain, action);
for (const chain of CHAINS.filter(wanted)) {
  let line;
  try {
    line = await runOn(chain);
  } catch (e) {
    failures++;
    line = `FAILED ${e.message.slice(0, 200)}`;
  }
  console.log(`${chain.name.padEnd(9)} ${line}`);
}
process.exit(failures ? 1 : 0);
