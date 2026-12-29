// Full funded run on a throwaway Hardhat chain. local.js starts it.
import assert from 'node:assert/strict';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { formatEther, toHex } from 'viem';
import { LOCAL } from '../../src/chains/list.js';
import { quote, prepare, race, settle } from '../../src/chains/engine.js';
import { rpc } from '../../src/chains/rpc.js';
const bal = async (a) => BigInt(await rpc(LOCAL.rpc, 'eth_getBalance', [a, 'latest']));
const [rich] = await rpc(LOCAL.rpc, 'eth_accounts');
const key = generatePrivateKey();
const { address } = privateKeyToAccount(key);
const home = privateKeyToAccount(generatePrivateKey()).address;
const q = await quote(LOCAL, address);
const feeBefore = await bal(LOCAL.feeTo);
await rpc(LOCAL.rpc, 'eth_sendTransaction', [{ from: rich, to: address, value: toHex(q.total) }]);
while ((await bal(address)) < q.total) await new Promise((r) => setTimeout(r, 100));
const out = await race(LOCAL, await prepare(LOCAL, key, q));
console.log({ confirmed: out.confirmed, medianMs: out.medianMs, error: out.error });
const s = await settle(LOCAL, key, home, true);
console.log(
  'funded',
  formatEther(q.total),
  'refunded',
  formatEther(s.refunded),
  'left',
  formatEther(await bal(address)),
);
assert.equal(out.error, null);
assert.ok(out.confirmed > 10);
assert.equal(await bal(home), s.refunded);
assert.equal((await bal(LOCAL.feeTo)) - feeBefore, BigInt(LOCAL.feeWei));
console.log('OK');
