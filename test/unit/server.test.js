import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { CHAINS } from '../../src/chains/list.js';
import { makeFreeRuns } from '../../src/server/free-runs.js';
import { HttpError } from '../../src/server/http-error.js';
import { makeLimits } from '../../src/server/limits.js';
import { openResults, wellFormed } from '../../src/server/results.js';
import { makeHandler } from '../../src/server/routes.js';

const base = CHAINS.find((c) => c.name === 'Base');
const stellar = CHAINS.find((c) => c.xlm);
const evmHash = (n) => `0x${String(n).padStart(64, '0')}`;
const goodRun = {
  action: 'send',
  waits: [200, 210],
  hashes: [evmHash(1), evmHash(2)],
  taps: 2,
  medianMs: 205,
};

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'beat-'));
const paid = [];
const faucet = {
  status: (chain) => ({ chainId: chain.id, ready: true, races: 5n }),
  nextRun: () => 60_000,
  drip: async (...order) => {
    if (order[1] === 'nobody') throw new HttpError(400, 'Bad request');
    paid.push(order);
    return evmHash(9);
  },
};
const server = http.createServer(
  makeHandler({
    dev: false,
    chains: CHAINS,
    faucet,
    results: openResults(path.join(folder, 'results.jsonl'), CHAINS, { withFirst: false }),
  }),
);
let url;
before(async () => {
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  url = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  fs.rmSync(folder, { recursive: true });
});

const post = (route, body, type = 'application/json') =>
  fetch(url + route, { method: 'POST', headers: { 'content-type': type }, body });

test('a run needs matching waits and hashes, and each hash once', () => {
  assert.ok(wellFormed(goodRun, base));
  assert.ok(!wellFormed({ ...goodRun, waits: [200] }, base));
  assert.ok(!wellFormed({ ...goodRun, waits: [200, -1] }, base));
  assert.ok(!wellFormed({ ...goodRun, hashes: [evmHash(1), evmHash(1)] }, base));
  assert.ok(!wellFormed({ ...goodRun, action: 'hits' }, base), 'an action we do not have');
  assert.ok(!wellFormed(goodRun, undefined));
});
test('a packed run cannot claim a median below its shortest wait', () => {
  const run = { action: 'send', waits: [3000], hashes: ['a'.repeat(64)], taps: 40, medianMs: 5000 };
  assert.ok(wellFormed(run, stellar));
  assert.ok(!wellFormed({ ...run, medianMs: 2000 }, stellar));
});
test('the faucet limits visitors and chains, and a failed payment does not count', () => {
  let time = 0;
  const { take, wait } = makeLimits({ perVisitor: 2, perChain: 3, now: () => time });
  take('a', 1);
  const takeBack = take('a', 1);
  assert.throws(() => take('a', 2), /reached the limit/);
  assert.equal(wait('a'), 3600_000);
  takeBack();
  assert.equal(wait('a'), 0);
  take('a', 1);
  take('b', 1);
  assert.throws(() => take('c', 1), /Too many visitors/);
  time = 3600_001;
  take('a', 1);
});
test('a free run is counted once, with its top-ups, and per chain', () => {
  let time = 0;
  const runs = makeFreeRuns({ perVisitor: 1, perChain: 9, now: () => time });
  runs.count(1, 'run A', 'ip')(); // taken back, as after a failed payment
  runs.count(1, 'run A', 'ip');
  runs.count(1, 'run A', 'ip');
  runs.count(1, 'run A', 'ip');
  assert.throws(() => runs.count(1, 'run A', 'ip'), /reached the limit/, 'two top-ups at most');
  assert.throws(() => runs.count(1, 'run B', 'ip'), /reached the limit/);
  assert.equal(runs.next(2, 'ip'), 0);
  runs.count(2, 'run C', 'ip');
  runs.count(3, 'run A', 'ip');
  assert.ok(runs.next(3, 'ip') > 0, 'the same address on another chain is another run');
  time = 1800_000;
  assert.equal(runs.next(1, 'ip'), 1800_000);
  time = 3600_000;
  assert.equal(runs.next(1, 'ip'), 0);
});
test('damaged lines in the results are skipped', () => {
  const file = path.join(folder, 'damaged.jsonl');
  const row = { chainId: base.id, action: 'send', medianMs: 300, hashes: [evmHash(5)] };
  fs.writeFileSync(file, `${JSON.stringify(row)}\n{"chainId":\n`);
  const quiet = test.mock.method(console, 'error', () => {});
  const summary = openResults(file, CHAINS, { withFirst: false }).summary();
  quiet.mock.restore();
  assert.equal(summary.find((c) => c.chainId === base.id).actions.send.runs, 1);
});
test('a run is saved once, and only after the chain confirms it', async () => {
  let real = false;
  const check = async () => {
    if (!real) throw new Error('Not on the chain');
  };
  const results = openResults(path.join(folder, 'saved.jsonl'), CHAINS, { withFirst: false, check });
  const run = { ...goodRun, chainId: base.id };
  await assert.rejects(results.save(run), /Not on the chain/);
  real = true;
  await results.save(run);
  await assert.rejects(results.save(run), /Already saved/);
  assert.equal(results.summary().find((c) => c.chainId === base.id).actions.send.runs, 1);
});
test('the server refuses what it cannot use', async () => {
  const status = async (answer) => (await answer).status;
  assert.equal(await status(post('/api/faucet', '{}', 'text/plain')), 415);
  assert.equal(await status(post('/api/faucet', 'no json')), 400);
  assert.equal(await status(post('/api/faucet', '[')), 400);
  assert.equal(await status(post('/api/results', JSON.stringify({ x: 'x'.repeat(70_000) }))), 413);
  assert.equal(await status(post('/api/results', JSON.stringify({ ...goodRun, chainId: 1 }))), 400);
  assert.equal(await status(fetch(`${url}/api/price?chain=1&action=send`)), 404);
  assert.equal(await status(fetch(`${url}/api/block?chain=${base.id}&tx=nope`)), 404);
  assert.equal(await status(fetch(`${url}/..%2fpackage.json`)), 404);
  assert.equal(await status(fetch(`${url}/%E0%A4%A`)), 400);
});
test('the faucet route passes the request on and shows the reason of a refusal', async () => {
  const order = { chainId: base.id, address: '0x1', action: 'send' };
  const good = await (await post('/api/faucet', JSON.stringify(order))).json();
  assert.deepEqual(good, { ok: true, hash: evmHash(9) });
  assert.deepEqual(paid[0].slice(0, 2), [base.id, '0x1']);
  const bad = await post('/api/faucet', JSON.stringify({ ...order, address: 'nobody' }));
  assert.equal(bad.status, 400);
  assert.deepEqual(await bad.json(), { error: 'Bad request' });
  const { races, nextRunMs } = await (await fetch(`${url}/api/faucet?chain=${base.id}`)).json();
  assert.equal(races, '5', 'amounts of coins travel as text');
  assert.equal(nextRunMs, 60_000);
  const waits = await (await fetch(`${url}/api/free-runs`)).json();
  assert.equal(waits[base.id], 60_000);
});
