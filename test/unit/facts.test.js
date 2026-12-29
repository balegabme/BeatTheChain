import test from 'node:test';
import assert from 'node:assert/strict';
import { PAIRS, ratioFact, waitFact, times } from '../../src/client/lib/facts.js';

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
