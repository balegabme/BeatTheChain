// Read-only: prints what a run would cost on each chain right now, and its block time.
import { formatEther } from 'viem';
import { CHAINS } from '../../src/chains/list.js';
import { quote, blockMs } from '../../src/chains/engine.js';
for (const c of CHAINS)
  try {
    const q = await quote(c, '0x1111111111111111111111111111111111111234');
    console.log(
      c.name.padEnd(11),
      'txs',
      q.n,
      'gas',
      q.gas,
      'fund',
      formatEther(q.total),
      c.symbol,
      'l1',
      q.l1,
      'block',
      Math.round(await blockMs(c)),
      'ms',
    );
  } catch (e) {
    console.log(c.name, 'ERR', e.message.slice(0, 200));
  }
