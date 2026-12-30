import test from 'node:test';
import assert from 'node:assert/strict';
import { lay } from '../../src/client/parts/block-wall.js';
import { curve, fitted, verdict } from '../../src/client/parts/curve.js';
import { heading } from '../../src/client/parts/tag.js';
import { ago, versus } from '../../src/client/run/my-runs.js';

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
  assert.match(curve(all.slice(0, 3), 190, who).head, /Your run and the earlier ones/);
  assert.equal(curve([], 190, who).chart, '');
  assert.ok(!/NaN/.test(curve([200, 200, 200, 200, 200], 200, who).chart));
});
