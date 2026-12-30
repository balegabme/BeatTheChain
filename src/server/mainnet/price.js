// What a run would cost on the main network of a chain. Only the simulated checkout uses it.
import { workOf } from '../../chains/actions.js';
import { txCount } from '../../chains/util.js';
import { MAIN } from './networks.js';
import { call } from './read.js';

const IDS = {
  XLM: 'stellar',
  ETH: 'ethereum',
  MON: 'monad',
  SEI: 'sei-network',
  AVAX: 'avalanche-2',
  BNB: 'binancecoin',
  POL: 'polygon-ecosystem-token',
  SOMI: 'somnia',
  BERA: 'berachain-bera',
  SOL: 'solana',
};
// Gas of one action of our contract, measured on the test networks.
const GAS = { send: 21_000n, game: 30_400n, swap: 69_200n, mint: 56_600n };
const SAFETY = 150n; // gas can get more expensive while a player pays, so ask for 150 percent
// The smallest fees and the deposit an account needs, in stroops and lamports.
const STELLAR = { payment: 100n, contractCall: 400n, deposit: 10_000_000n, packed: 300 };
const SOLANA = { payment: 5000n, deposit: 890_880n };
const FEE_USD = 0.05; // an example, nobody is charged
const KEEP_MS = 5 * 60_000;

const saved = new Map();
/** Remembers an answer for a few minutes, and keeps using the old one while the source is down. */
function keep(name, ask) {
  const old = saved.get(name);
  if (old && Date.now() - old.at < KEEP_MS) return old.data;
  const data = ask().catch((e) => {
    if (old) return old.data;
    saved.delete(name);
    throw e;
  });
  saved.set(name, { at: Date.now(), data });
  return data;
}
const dollars = () =>
  keep('usd', async () => {
    const r = await fetch(
      `https://api.coingecko.com/api/v3/simple/price?ids=${Object.values(IDS).join(',')}&vs_currencies=usd`,
      { signal: AbortSignal.timeout(8000) },
    );
    if (!r.ok) throw new Error(`Prices answered ${r.status}`);
    return r.json();
  });

/** The sums, apart from the network so they can be tested. Amounts are in the smallest unit of the coin. */
export function bill({ units, each, transfer, held = 0n, margin = 100n, usd, decimals }) {
  const work = BigInt(units) * each;
  const network = (work * margin) / 100n + transfer; // the last transfer brings the rest back
  const fee = (BigInt(Math.round((FEE_USD / usd) * 1e9)) * 10n ** BigInt(decimals)) / 1_000_000_000n || 1n;
  return { units, each, transfer, held, network, fee, total: network + held + fee, usd, decimals };
}
export async function price(chain, action) {
  const symbol = chain.mainSymbol ?? chain.symbol;
  const decimals = chain.decimals ?? 18;
  const gas = () =>
    keep(`gas${chain.id}`, async () => BigInt(await call(MAIN[chain.id].rpc, 'eth_gasPrice', [])));
  const [list, gasPrice] = await Promise.all([dollars(), chain.svm || chain.xlm ? 0n : gas()]);
  const usd = list[IDS[symbol]]?.usd;
  if (!usd) throw new Error('No price');
  const base = { units: txCount(chain, action), usd, decimals };
  const sums = chain.xlm
    ? bill({
        ...base,
        units: action === 'hits' ? STELLAR.packed : base.units,
        each: action === 'mint' ? STELLAR.contractCall : STELLAR.payment,
        transfer: STELLAR.payment,
        held: STELLAR.deposit,
      })
    : chain.svm
      ? bill({ ...base, each: SOLANA.payment, transfer: SOLANA.payment, held: SOLANA.deposit })
      : bill({
          ...base,
          each: GAS[workOf(action)] * gasPrice,
          transfer: GAS.send * gasPrice,
          margin: SAFETY,
        });
  return { ...sums, symbol };
}
