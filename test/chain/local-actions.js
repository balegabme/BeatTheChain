// Every action, funded, on a throwaway Hardhat chain. local.js starts it.
import assert from 'node:assert/strict';
import { formatEther, toHex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { LOCAL } from '../../src/chains/list.js';
import { rpc } from '../../src/chains/rpc.js';
import { ARENA } from '../../src/chains/deployed.js';
import { prepare, quote, race, settle, verify } from '../../src/chains/engine.js';
import { FACTORY, initData } from '../../scripts/deploy/evm.js';

const call = (m, ...p) => rpc(LOCAL.rpc, m, p);
const bal = async (a) => BigInt(await call('eth_getBalance', a, 'latest'));
const [rich] = await call('eth_accounts');
await call(
  'hardhat_setCode',
  FACTORY,
  '0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffe03601600081602082378035828234f58015156039578182fd5b8082525050506014600cf3',
);
await call('eth_sendTransaction', { from: rich, to: FACTORY, data: initData, gas: toHex(8_000_000) });
while ((await call('eth_getCode', ARENA, 'latest')) === '0x') await new Promise((r) => setTimeout(r, 200));
for (const action of ['game', 'swap', 'mint']) {
  const key = generatePrivateKey();
  const { address } = privateKeyToAccount(key);
  const home = privateKeyToAccount(generatePrivateKey()).address;
  const q = await quote(LOCAL, address, action);
  await call('eth_sendTransaction', { from: rich, to: address, value: toHex(q.total) });
  while ((await bal(address)) < q.total) await new Promise((r) => setTimeout(r, 100));
  const p = await prepare(LOCAL, key, q, action);
  const out = await race(LOCAL, p);
  const s = await settle(LOCAL, key, home, true);
  console.log(action, {
    gas: q.gas,
    setup: q.setup,
    confirmed: out.confirmed,
    medianMs: out.medianMs,
    error: out.error,
    funded: formatEther(q.total),
    back: formatEther(s.refunded),
  });
  assert.equal(out.error, null);
  assert.ok(out.confirmed > 10);
  assert.ok(p.mode.setup);
  await verify(LOCAL, out.hashes, action);
  await assert.rejects(verify(LOCAL, out.hashes.slice(0, 1), 'send'));
  assert.equal(await bal(home), s.refunded);
  assert.equal((await quote(LOCAL, address, action)).setup, 0n);
}
console.log('OK');
