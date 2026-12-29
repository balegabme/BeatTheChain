import test from 'node:test';
import assert from 'node:assert/strict';

// The module sits on top of the page, which does not exist here.
globalThis.document = { getElementById: () => ({}) };
globalThis.matchMedia = () => ({ matches: false });
const { gap, scaleOf } = await import('../../src/client/parts/compare.js');

const row = (name, medianMs, runs, rest) => ({ c: { name }, medianMs, runs, ...rest });

test('a bar is cut only when its chain is far slower than all others', () => {
  assert.equal(scaleOf([{ medianMs: 100 }, { medianMs: 200 }]), 200);
  assert.equal(scaleOf([{ medianMs: 100 }, { medianMs: 200 }, { medianMs: 501 }]), 320);
  assert.equal(scaleOf([{ medianMs: 700 }]), 700);
});
test('the headline leaves out chains with too few runs', () => {
  const rows = [row('Quick', 100, 1), row('Fast', 200, 3), row('Slow', 800, 9, { now: true })];
  assert.match(gap(rows), /Fast is .* faster than Slow/);
  assert.equal(gap(rows.slice(0, 2)), '');
});
test('the run on screen counts, although it is only one', () => {
  const rows = [row('Fast', 200, 3), row('Mine', 800, undefined, { now: true, note: 'this run' })];
  assert.match(gap(rows), /faster than Mine/);
});
