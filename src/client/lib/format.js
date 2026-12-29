// Amounts, chains and hashes as the page writes them.
import { formatUnits } from 'viem';

export const coins = (units, c) => {
  const n = Number(formatUnits(units, c.decimals ?? 18));
  const a = Math.abs(n);
  return `${n < 0 ? '-' : ''}${a === 0 ? '0' : a >= 0.001 ? a.toFixed(4) : a.toFixed(18).replace(/^(0\.0*\d{3}).*/, '$1')} ${c.symbol}`;
};
/** The same amount in dollars, for prices from the server. */
export const usd = (units, p) => {
  const n = Number(formatUnits(units, p.decimals)) * p.usd;
  const a = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  return a === 0 || a >= 1
    ? `${sign}$${a.toFixed(2)}`
    : a >= 0.0001
      ? `${sign}$${a.toFixed(4).replace(/0{1,2}$/, '')}`
      : 'under $0.0001';
};
export const label = (c) => `${c.name} ${c.net}`;
export const short = (h) => `${h.slice(0, 6)}…${h.slice(-4)}`;
