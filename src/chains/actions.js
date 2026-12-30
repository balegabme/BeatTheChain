// What the chain has to do in a run. The labels are what players see.
export const ACTIONS = [
  { id: 'send', name: 'Payments', done: 'Payment', one: 'payment', many: 'payments' },
  { id: 'game', name: 'Game moves', done: 'Game move', one: 'game move', many: 'game moves' },
  { id: 'swap', name: 'Token swaps', done: 'Swap', one: 'swap', many: 'swaps' },
  { id: 'mint', name: 'NFT mints', done: 'NFT mint', one: 'NFT mint', many: 'NFT mints' },
];
/** Games, swaps and mints can need one transaction that readies the wallet. */
export const needsSetup = (id) => id !== 'send';
/** Minting needs our own program on Solana, which is not there yet. */
export const fits = (chain, id) => !(chain.svm && id === 'mint');
/** Whether a real run is possible. Our contract is not on the chains marked `bare`, so they can only do payments. */
export const can = (chain, id) => fits(chain, id) && (!chain.bare || id === 'send');
export const actionOf = (id) => ACTIONS.find((a) => a.id === id);
