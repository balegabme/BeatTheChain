import test from 'node:test';
import assert from 'node:assert/strict';
import { bill } from '../../src/server/mainnet/price.js';

test('a simulated bill adds up', () => {
  const p = bill({ units: 10, each: 1000n, transfer: 500n, held: 70n, margin: 150n, usd: 2, decimals: 6 });
  assert.equal(p.network, 15_500n);
  assert.equal(p.fee, 25_000n); // $0.05 of a $2 coin with 6 decimals
  assert.equal(p.total, p.network + p.fee + p.held);
  assert.ok(p.total - p.fee - p.transfer - 10n * p.each > 0n); // something is left even when every transaction runs
});
