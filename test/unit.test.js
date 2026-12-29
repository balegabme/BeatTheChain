import test from 'node:test';
import assert from 'node:assert/strict';
import { confirm } from '../src/evm.js';
import { lay } from '../src/block.js';
import { curve, fitted, verdict } from '../src/curve.js';
import { heading } from '../src/tag.js';
import { ago, versus } from '../src/mine.js';
import { PAIRS, ratioFact, waitFact, times } from '../src/facts.js';
import { median, maxTx } from '../src/common.js';
import * as stellar from '../src/stellar.js';
import { decodeAddress, encodeAddress } from '../src/xdr.js';
import { startOf } from '../src/engine.js';
import { ACTIONS, can, fits } from '../src/actions.js';
import { CHAINS } from '../src/chains.js';
import { bill } from '../server/price.js';
import { MAIN } from '../server/traffic.js';
import { address, b58, isAddress, transfer, unb58 } from '../src/svm.js';

test('speed pairs match the speeds they name', () => {
  const v = {
    'a racehorse': 70,
    'Usain Bolt at full sprint': 44.7,
    'a cyclist': 20,
    'a jogger': 10,
    'a cheetah': 104,
    'a high-speed train': 300,
    'a car on the motorway': 100,
    'someone walking': 5,
    'a person walking': 5,
    'an airliner': 900,
    'a garden snail': 0.05,
    sound: 1235,
    'the space station': 27600,
    'the Earth going round the Sun': 29.8 * 3600,
    'the Moon going round the Earth': 1.022 * 3600,
  };
  for (const [r, a, b] of PAIRS)
    assert.ok(Math.abs(v[a] / v[b] / r - 1) < 0.03, `${a} / ${b} = ${v[a] / v[b]}, not ${r}`);
});
test('facts', () => {
  assert.match(ratioFact(30), /Earth going round the Sun/);
  assert.equal(ratioFact(1 / 30), ratioFact(30));
  assert.equal(ratioFact(1.1), null);
  assert.equal(ratioFact(Infinity), null);
  assert.equal(times(4.04), '4×');
  assert.match(waitFact(400), /3\.0 times/);
  assert.match(waitFact(12000), /92 km/);
});
test('median and run size', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  assert.equal(median([]), null);
  assert.equal(maxTx({ fastMs: 80 }), 120);
  assert.equal(maxTx({ fastMs: 6000 }), 4);
});
test('solana addresses and transactions', () => {
  // RFC 8032 test 1: a known secret and its public key.
  const key = '0x9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60';
  assert.equal(
    address(key),
    b58(Buffer.from('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a', 'hex')),
  );
  assert.equal(b58(unb58('11111111111111111111111111111111')), '11111111111111111111111111111111');
  assert.ok(isAddress('11111111111111111111111111111111'));
  assert.ok(!isAddress('0x1234'));
  const me = address(key);
  const h = '51i2yhLhGbRY4SHYE1XQXBrU89Zdwmu4KjvL2KATT35R';
  assert.notEqual(transfer(key, me, 1n, h).hash, transfer(key, me, 2n, h).hash);
});
test('stellar addresses', () => {
  // The same RFC 8032 key, and an address from Stellar's docs.
  const key = '0x9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60';
  const me = stellar.address(key);
  assert.equal(
    Buffer.from(decodeAddress(me)).toString('hex'),
    'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a',
  );
  assert.equal(encodeAddress(decodeAddress(me)), me);
  assert.ok(stellar.isAddress('GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7'));
  assert.ok(!stellar.isAddress(me.slice(0, -1) + (me.endsWith('A') ? 'B' : 'A')));
  assert.ok(!stellar.isAddress('0x1234'));
  assert.ok(!stellar.isAddress(''));
});
test('a hits race starts half a second after a ledger closes', () => {
  assert.equal(startOf({ closed: 1000 }, 0), 1500);
  assert.equal(startOf({ closed: 1000 }, 1500), 1500);
  assert.equal(startOf({ closed: 1000 }, 1501), 6500);
});

test('the ledger beat comes from the earliest sighting, and stragglers do not move it', () => {
  assert.equal(stellar.beatOf([1000]), 1000);
  assert.equal(stellar.beatOf([1000, 6400]), 6000);
  assert.equal(stellar.beatOf([1400, 6000]), 6000);
  assert.equal(stellar.beatOf([1100, 6000, 11_300, 17_600]), 16_000);
  assert.equal(stellar.beatOf([1000, 7600]), 6000);
});

test('a simulated bill adds up', () => {
  const p = bill({ units: 10, each: 1000n, transfer: 500n, held: 70n, margin: 150n, usd: 2, decimals: 6 });
  assert.equal(p.network, 15_500n);
  assert.equal(p.fee, 25_000n); // $0.05 of a $2 coin with 6 decimals
  assert.equal(p.total, p.network + p.fee + p.held);
  assert.ok(p.total - p.fee - p.transfer - 10n * p.each > 0n); // something is left even when every transaction runs
});

test('chains without test coins offer only transfers for real', () => {
  assert.equal(new Set(CHAINS.map((c) => c.id)).size, CHAINS.length);
  for (const c of CHAINS) {
    assert.ok(MAIN[c.id], `${c.name} has no main network`);
    assert.ok(can(c, 'send'));
    for (const { id } of ACTIONS)
      if (can(c, id)) assert.ok(fits(c, id));
      else assert.ok(c.bare || !fits(c, id));
    if (c.bare) {
      assert.ok(c.blockMs);
      assert.ok(fits(c, 'swap') && !can(c, 'swap'));
    }
  }
});

test('a move towards the label keeps it open, other moves do not', () => {
  const box = { left: 100, right: 300, top: 50, bottom: 90 };
  assert.ok(heading(150, 300, 152, 290, box));
  assert.ok(!heading(150, 300, 200, 300, box)); // sideways
  assert.ok(!heading(150, 300, 150, 310, box)); // away
  assert.ok(!heading(150, 300, 250, 290, box)); // misses it
});

test('a new run is compared with earlier runs of the same kind', () => {
  const say = (ms) => `${ms} ms`;
  const old = [
    { chain: 1, act: 'send', ms: 300 },
    { chain: 1, act: 'send', ms: 200 },
    { chain: 2, act: 'send', ms: 5 },
  ];
  assert.equal(versus(old, { chain: 3, act: 'send', ms: 1 }, say), '');
  assert.equal(versus(old, { chain: 1, act: 'send', ms: 150 }, say), 'Your fastest run here so far.');
  assert.equal(versus(old, { chain: 1, act: 'send', ms: 250 }, say), '50 ms faster than your last run here.');
  assert.equal(versus(old, { chain: 1, act: 'send', ms: 340 }, say), '40 ms slower than your last run here.');
  assert.equal(ago(3 * 3_600_000), '3 h ago');
});
test('a block wall has no holes and keeps the order', () => {
  const marks = Array.from({ length: 97 }, (_, i) => [i % 2, 1 + ((i * 7) % 4)]);
  const { bricks, rows } = lay(marks, 11);
  assert.equal(bricks.length, 97);
  for (let y = 0; y < rows - 1; y++)
    assert.equal(
      bricks.filter((b) => b.y === y).reduce((n, b) => n + b.w, 0),
      11,
    );
  assert.ok(
    bricks.every(
      (b, i) =>
        !i || b.y > bricks[i - 1].y || (b.y === bricks[i - 1].y && b.x === bricks[i - 1].x + bricks[i - 1].w),
    ),
  );
  assert.equal(lay([], 8).rows, 0);
});
test('the curve compares a run with the real earlier ones', () => {
  const all = [200, 202, 204, 206, 208];
  const f = fitted(all);
  assert.equal(f.mean, 204);
  assert.ok(Math.abs(f.sd - 3.162) < 0.001);
  assert.deepEqual(
    [190, 204.5, 220].map((ms) => verdict(ms, f)),
    [-1, 0, 1],
  );
  const who = { chain: 'Base', many: 'payments', sim: false };
  assert.match(curve(all, 190, who).text, /Faster than all of them/);
  assert.match(curve(all, 9000, who).chart, /off the chart/);
  assert.match(curve(all.slice(0, 3), 190, who).head, /Too few/);
  assert.equal(curve([], 190, who).chart, '');
  assert.ok(!/NaN/.test(curve([200, 200, 200, 200, 200], 200, who).chart));
});
test('a dropped connection does not end a run', async () => {
  const real = globalThis.fetch;
  const seen = [];
  let sends = 0;
  globalThis.fetch = async (_, o) => {
    const { method } = JSON.parse(o.body);
    seen.push(method);
    if (method === 'eth_sendRawTransaction' && ++sends === 1) throw new TypeError('Failed to fetch');
    return {
      json: async () => ({
        result:
          method === 'eth_getTransactionReceipt'
            ? sends > 1
              ? { transactionHash: '0x1', status: '0x1', blockNumber: '0x1' }
              : null
            : '0x1',
      }),
    };
  };
  try {
    await confirm(
      { id: 1, rpc: 'http://test' },
      { raw: '0x', hash: '0x1', from: '0x2', nonce: 0 },
      { sync: false },
    );
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(sends, 2);
});
