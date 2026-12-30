// The bill of a run. The start page and the payment screen show the expected one, and during the run it counts up.
import { sumOf } from '../run/prices.js';
import { coins, tiny, usd } from '../lib/format.js';

const row = (kind, name, value) => `<div class="${kind}"><dt>${name}</dt><dd>${value}</dd></div>`;

/**
 * @param {import('../run/prices.js').Cost} cost
 * @param {number} count payments made or expected
 * @param {{ sum: string, back?: string, fee?: string }} names of the last lines. Without `back` the refund is left out
 */
export function costRows(cost, count, { sum, back, fee = 'Platform fee' }) {
  const { coin } = cost;
  const total = sumOf(cost, count);
  const dollars = coin.usd ? `<small>${usd(total, coin)}</small>` : '';
  return `${row('work', `<b>${count}</b> ${count === 1 ? cost.one : cost.many} × ${tiny(cost.each, coin)}`, coins(BigInt(count) * cost.each, coin))}
    ${row('', cost.otherName, coins(cost.other, coin))}
    ${row('', fee, coins(cost.fee, coin))}
    ${row('sum', sum, `${dollars}${coins(total, coin)}`)}
    ${back ? row('back', back, coins(cost.paid > total ? cost.paid - total : 0n, coin)) : ''}`;
}
