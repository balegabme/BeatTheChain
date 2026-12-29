import { formatEther } from 'viem';
import { CALLS, JOIN } from './arena.js';
import { call } from './rpc.js';
import { ARENA } from '../deployed.js';

/** What one transaction did, read straight from the chain. Null while the RPC does not know it. */
export async function describe(chain, hash) {
  const r = await call(chain, 'eth_getTransactionReceipt', [hash]);
  if (!r) return null;
  const [tx, block] = await Promise.all([
    call(chain, 'eth_getTransactionByHash', [hash]),
    call(chain, 'eth_getBlockByNumber', [r.blockNumber, false]),
  ]);
  const log = r.logs.find((l) => l.address.toLowerCase() === ARENA.toLowerCase());
  const word = (i) => BigInt('0x' + log.data.slice(2 + i * 64, 66 + i * 64));
  const amount = (x) => Number(formatEther(x)).toFixed(2);
  let what =
    r.from === r.to
      ? 'Coins sent to the same wallet'
      : r.to?.toLowerCase() === ARENA.toLowerCase()
        ? 'Call to the Beat the chain contract'
        : 'Coins sent';
  if (tx?.input === JOIN) what = 'Setup: a character, test tokens and a first NFT';
  else if (log?.topics[0] === CALLS.game.event)
    what = `Game move: ${word(0)} damage, the monster has ${word(1)} HP left`;
  else if (log?.topics[0] === CALLS.swap.event)
    what = `Swap: ${amount(word(1))} ${word(0) ? 'tGOLD for' : 'tGEMS for'} ${amount(word(2))} ${word(0) ? 'tGEMS' : 'tGOLD'}`;
  else if (log?.topics[0] === CALLS.mint.event) what = `NFT mint: number ${BigInt(log.topics[3])}`;
  return {
    ok: BigInt(r.status) === 1n,
    what,
    block: Number(BigInt(r.blockNumber)),
    at: block ? Number(BigInt(block.timestamp)) * 1000 : null,
    from: r.from,
    to: r.to,
    value: BigInt(tx?.value ?? 0),
    gas: BigInt(r.gasUsed),
    raw: { transaction: tx, receipt: r },
  };
}
