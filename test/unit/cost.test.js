import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LAST_HIT_MS, runMs } from '../../src/chains/engine.js';
import { CHAINS } from '../../src/chains/list.js';
import { LEDGER_MS, SEND_AT, START_AFTER } from '../../src/chains/stellar/ledger-beat.js';
import { costRows } from '../../src/client/parts/cost-panel.js';
import { expected, sumOf, testCost } from '../../src/client/run/prices.js';

const stellar = CHAINS.find((c) => c.xlm);
const quote = { usual: { each: 100n, other: 100n }, fee: 1000n };

test('a Stellar hits race fills exactly three ledgers', () => {
  const closes = [1, 2, 3, 4].map((n) => n * LEDGER_MS - START_AFTER);
  assert.equal(closes.filter((t) => t < runMs('hits')).length, 3);
  const lastSend = 2 * LEDGER_MS + SEND_AT - START_AFTER;
  assert.ok(LAST_HIT_MS < lastSend);
  assert.equal(expected(stellar, 'hits'), 83);
});

test('the cost of a run adds up and the rest comes back', () => {
  const cost = testCost(stellar, 'hits', quote, 50_000n);
  assert.equal(sumOf(cost, 0), 1100n);
  assert.equal(sumOf(cost, 83), 9400n);
  const rows = costRows(cost, 83, { sum: 'Cost so far', back: 'Comes back' });
  assert.match(rows, /<b>83<\/b> payments × 100 stroops/);
  assert.match(rows, /0\.0041 XLM/); // 50,000 less 9,400 stroops
});
