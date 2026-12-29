import assert from 'node:assert/strict';
import test from 'node:test';
import { evmBlock, solanaMarks, widths } from '../../src/server/mainnet/blocks.js';

test('bricks get wider with the work, compared with the rest of the block', () => {
  assert.deepEqual(widths([5, 5, 5, 5]), [1, 1, 1, 1]);
  const work = Array.from({ length: 100 }, (_, i) => i);
  assert.deepEqual(
    [0, 60, 85, 99].map((i) => widths(work)[i]),
    [1, 2, 3, 4],
  );
  assert.deepEqual(widths([]), []);
});
test('an EVM block tells payments from app calls', () => {
  const block = evmBlock({
    number: '0x10',
    timestamp: '0x64',
    gasLimit: '0x3e8',
    gasUsed: '0xfa',
    transactions: [
      { hash: '0xa', gas: '0x5208', input: '0x', to: '0x1' },
      { hash: '0xb', gas: '0x5208', input: '0xabcd', to: '0x1' },
      { hash: '0xc', gas: '0x5208', input: '0x', to: null }, // creates a contract
    ],
  });
  assert.deepEqual(
    [block.number, block.at, block.count, block.full],
    [16, 100_000, 3, 0.25],
    'hex numbers are read',
  );
  assert.deepEqual(block.marks, [
    [0, 1, '0xa'],
    [1, 1, '0xb'],
    [1, 1, '0xc'],
  ]);
});
test('a chain without a useful gas limit shows no fill level', () => {
  const block = { number: '0x1', timestamp: '0x1', gasUsed: '0x1', transactions: [] };
  assert.equal(evmBlock({ ...block, gasLimit: '0x4000000000000' }).full, null);
});
test('a Solana block leaves the votes out', () => {
  const SYSTEM = '11111111111111111111111111111111';
  const tx = (hash, ...keys) => ({
    transaction: { accountKeys: keys.map((pubkey) => ({ pubkey })), signatures: [hash] },
  });
  const block = solanaMarks(
    {
      blockTime: 7,
      transactions: [
        tx('vote', 'a', 'Vote111111111111111111111111111111111111111'),
        tx('payment', 'a', 'b', SYSTEM),
        tx('app', 'a', 'b', 'c', 'd', 'e', SYSTEM),
      ],
    },
    42,
  );
  assert.equal(block.count, 2);
  assert.deepEqual(
    block.marks.map(([kind, , hash]) => [kind, hash]),
    [
      [0, 'payment'],
      [1, 'app'],
    ],
  );
});
