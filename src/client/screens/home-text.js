// The fixed texts of the start page: how a run works, and the questions.
import { chains } from '../lib/state.js';

// Small drawings in the style of the picture
const RED = '#dc2015';
const GREY = '#8a8a8a';
const box = (x, y, w, h, c = '#111') => `<path fill="${c}" d="M${x} ${y}h${w}v${h}h-${w}z"/>`;
const brick = (x, reds) =>
  [0, 1, 2, 3, 4, 5]
    .map((i) =>
      box(x + (i % 2) * 11, 32 - (i >> 1) * 10, 10, 9, reds.includes(i) ? RED : i % 4 ? '#111' : GREY),
    )
    .join('');
const drawing = (body) => `<svg viewBox="0 0 96 44" aria-hidden="true">${body}${box(0, 42, 96, 1.5)}</svg>`;
const STEPS = [
  [
    'Pay in',
    'Your run gets its own wallet and the coins go in. We pay for one run an hour, or you use your own wallet.',
    box(2, 20, 20, 6, RED) + box(28, 22, 14, 2, RED) + box(48, 8, 42, 30) + box(78, 19, 12, 8, '#fff'),
  ],
  [
    'Send',
    'Payments, game moves, swaps or mints go out for 10 seconds, one by one or five at once. Many payments on Stellar get 15.',
    box(6, 10, 18, 6, RED) +
      box(36, 24, 18, 6, RED) +
      box(64, 13, 18, 6, RED) +
      box(18, 34, 12, 3, GREY) +
      box(76, 30, 14, 3),
  ],
  [
    'Wait',
    'We time each one until the chain seals it into a block.',
    brick(70, [0, 1]) + box(6, 22, 56, 2.5, RED) + box(6, 17, 1.5, 12, RED) + box(60.5, 17, 1.5, 12, RED),
  ],
  [
    'Get the rest back',
    'Unused coins return to where they came from.',
    brick(4, [0, 1, 2]) + box(40, 24, 11, 6, RED) + box(58, 24, 11, 6, RED) + box(76, 24, 11, 6, RED),
  ],
];
const names = (bare) =>
  chains
    .filter((c) => !!c.bare === bare)
    .map((c) => c.name)
    .join(', ');
const QUESTIONS = [
  [
    'Does this use real money?',
    () =>
      'No. Real runs use test coins, which are free and worth nothing. The simulated paid run uses no coins at all.',
  ],
  [
    'What is simulated in a paid run?',
    () =>
      'The wallet, the payment, the transactions and the refund. The prices are real: we read the gas price of the main network and the price of the coin, then add an example fee of $0.05. The small charge that some rollups add for storing data on Ethereum is left out. The run copies the usual wait on that chain and varies it a little.',
  ],
  [
    'Which chains can do a real run?',
    () =>
      `${names(false)}. For ${names(true)} we have no test coins yet. There you can simulate a run, or claim test coins above and pay with your own wallet.`,
  ],
  [
    'Which wallets work?',
    () =>
      'On the EVM chains and Solana, every extension that announces itself to the page, such as MetaMask, Rabby, Phantom or Solflare. On Stellar: Varial (formerly Freighter), Rabet, Hana, Klever, and xBull or Albedo, which open a window of their own. You approve one payment to the wallet of the run. What the run does not use goes back to the address that paid.',
  ],
  [
    'How often can I run for free?',
    () => 'Once an hour on each chain. With your own test coins there is no limit.',
  ],
  [
    'When does a transaction count as confirmed?',
    () =>
      'When a public server of the chain first reports it in a block. On Stellar it is final by then. Ethereum needs about 13 more minutes to make it final. Rollups such as Base report it once their operator has accepted it, and Ethereum secures it later. Solana counts the "confirmed" level.',
  ],
  [
    'What are the dark marks?',
    () =>
      'Real transactions from the main network of that chain, replayed at the same pace. Test networks are nearly empty, so without them you would see only your own.',
  ],
];

export const stepsList = () =>
  STEPS.map(([name, text, art]) => `<li>${drawing(art)}<b>${name}</b><span>${text}</span></li>`).join('');
export const questionsList = () =>
  QUESTIONS.map(
    ([question, answer]) => `<details><summary>${question}</summary><p>${answer()}</p></details>`,
  ).join('');
