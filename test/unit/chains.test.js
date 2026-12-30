import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, can, fits } from '../../src/chains/actions.js';
import { startOf } from '../../src/chains/engine.js';
import { confirm } from '../../src/chains/evm/evm.js';
import { CHAINS } from '../../src/chains/list.js';
import { address, b58, isAddress, unb58 } from '../../src/chains/solana/address.js';
import { pay } from '../../src/chains/solana/programs.js';
import { build } from '../../src/chains/solana/transaction.js';
import { beatOf } from '../../src/chains/stellar/ledger-beat.js';
import * as stellar from '../../src/chains/stellar/stellar.js';
import { decodeAddress, encodeAddress } from '../../src/chains/stellar/xdr.js';
import { median, packs, txCount } from '../../src/chains/util.js';
import { MAIN } from '../../src/server/mainnet/networks.js';

test('median', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  assert.equal(median([]), null);
});
test('a run can pay for every burst that fits in, and one to spare', () => {
  assert.equal(txCount({ fastMs: 200 }), 105); // every 500 ms for 10 seconds
  assert.equal(txCount({ fastMs: 6000 }), 15);
  assert.equal(txCount({ fastMs: 240, paceMs: 1500 }), 40); // every 1.5 seconds
  assert.deepEqual(
    CHAINS.filter(packs).map((c) => c.name),
    ['Stellar'],
  );
});
test('a Stellar quote covers four full ledgers of every action', async () => {
  const chain = CHAINS.find(packs);
  for (const { id } of ACTIONS) {
    const q = await stellar.quote(chain, '', id);
    assert.equal(q.n, 4, id);
    assert.ok(q.network > 400n * 10_000n, id);
  }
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
  const hash = '51i2yhLhGbRY4SHYE1XQXBrU89Zdwmu4KjvL2KATT35R';
  const send = (lamports) => build([key], [pay(me, me, lamports)], hash).hash;
  assert.notEqual(send(1n), send(2n));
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
test('a Stellar run starts half a second after a ledger closes', () => {
  assert.equal(startOf({ closed: 1000 }, 0), 1500);
  assert.equal(startOf({ closed: 1000 }, 1500), 1500);
  assert.equal(startOf({ closed: 1000 }, 1501), 6500);
});
test('the ledger beat comes from the earliest sighting, and stragglers do not move it', () => {
  assert.equal(beatOf([1000]), 1000);
  assert.equal(beatOf([1000, 6400]), 6000);
  assert.equal(beatOf([1400, 6000]), 6000);
  assert.equal(beatOf([1100, 6000, 11_300, 17_600]), 16_000);
  assert.equal(beatOf([1000, 7600]), 6000);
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
test('chains without test coins offer only payments for real', () => {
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
