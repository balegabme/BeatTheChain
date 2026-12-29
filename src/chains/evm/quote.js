// What a run costs at the current gas price.
import { encodeFunctionData, parseAbi, serializeTransaction } from 'viem';
import { CALLS, DEMO, JOIN, joined } from './arena.js';
import { call, estimate, read } from './rpc.js';
import { maxTx } from '../util.js';
import { ARENA } from '../deployed.js';

const PLAIN_GAS = 21_000n; // a transfer without data
const ORACLE = '0x420000000000000000000000000000000000000F'; // tells the price of storing data on Ethereum
const oracleAbi = parseAbi(['function getL1Fee(bytes) view returns (uint256)']);

const max = (a, b) => (a > b ? a : b);
const min = (a, b) => (a < b ? a : b);

/** What a layer 2 adds for storing one of our transactions on Ethereum. Doubled, because it moves. */
async function l1Fee(chain, tx) {
  if (!chain.opStack) return 0n;
  const sample = serializeTransaction({
    type: 'eip1559',
    chainId: chain.id,
    nonce: 100,
    value: 10n ** 15n,
    ...tx,
  });
  const data = encodeFunctionData({ abi: oracleAbi, functionName: 'getL1Fee', args: [sample] });
  try {
    return BigInt(await read(chain, ORACLE, data)) * 2n;
  } catch {
    return 0n; // no such fee here
  }
}
const suggestedTip = async (chain) => {
  try {
    return BigInt(await call(chain, 'eth_maxPriorityFeePerGas'));
  } catch {
    return 0n; // the chain has no tips
  }
};

/**
 * What a run costs right now. `total` is the amount to fund, with room for a rising price.
 * `usual` is what the chain will probably charge: for `each` action, and for the `other` transactions around the run.
 */
export async function quote(chain, address, action = 'send') {
  const act = CALLS[action];
  const pad = BigInt(chain.gasPad ?? 130);
  const works = act
    ? [0, 1].map((i) => estimate(chain, DEMO, ARENA, act.data(i)))
    : [estimate(chain, address, address)];
  const [gasPrice, wantedTip, setupGas, ...gasNeeded] = await Promise.all([
    call(chain, 'eth_gasPrice').then(BigInt),
    suggestedTip(chain),
    act ? joined(chain, address).then((yes) => (yes ? 0n : estimate(chain, address, ARENA, JOIN))) : 0n,
    ...works,
  ]);
  const most = gasNeeded.reduce(max);
  const gas = most === PLAIN_GAS ? most : (most * pad) / 100n;
  const setup = (setupGas * pad) / 100n;
  const maxFee = gasPrice * 2n;
  const tip = min(wantedTip, maxFee);
  const l1 = await l1Fee(chain, {
    gas,
    to: address,
    data: act?.data(0),
    maxFeePerGas: maxFee,
    maxPriorityFeePerGas: tip,
  });
  const usedGas = chain.gasPad ? gas : most; // Monad charges for the whole limit
  const usual = {
    each: usedGas * gasPrice + l1 / 2n,
    other: ((setup ? setupGas : 0n) + (PLAIN_GAS * 3n) / 2n) * gasPrice + (setup ? l1 : l1 / 2n),
  };
  const n = maxTx(chain);
  const count = BigInt(n);
  // The run at 1.5 times today's price, the refund and the fee payment at the most we allow, and the setup.
  const need =
    count * ((gas * gasPrice * 3n) / 2n + l1) + 2n * (gas * maxFee + l1) + (setup ? setup * maxFee + l1 : 0n);
  // `minWei` is meant for a run of plain transfers, so it grows with the gas.
  const floor = (BigInt(chain.minWei ?? 0) * (count * gas + setup)) / (count * PLAIN_GAS);
  const network = max(need, floor);
  const fee = BigInt(chain.feeWei ?? 0);
  return {
    n,
    gas,
    setup,
    maxFee,
    tip,
    l1,
    fee,
    usual,
    network,
    total: network + fee,
    enough: ((need + fee) * 8n) / 10n,
  };
}
