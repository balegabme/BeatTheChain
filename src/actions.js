// What the chain has to do in a race. The labels are what players see.
export const ACTIONS = [
  {
    id: 'hits',
    name: 'Many payments',
    note: 'Packed into one block',
    done: 'Payments sealed',
    one: 'payment',
    many: 'payments',
  },
  {
    id: 'send',
    name: 'Send coins',
    note: 'A plain transfer',
    done: 'Coins sent',
    one: 'transfer',
    many: 'transfers',
  },
  {
    id: 'game',
    name: 'Game move',
    note: 'Hit a monster, save the result',
    done: 'Monster hit',
    one: 'game move',
    many: 'game moves',
  },
  {
    id: 'swap',
    name: 'Token swap',
    note: 'Trade in a real pool',
    done: 'Tokens swapped',
    one: 'swap',
    many: 'swaps',
  },
  {
    id: 'mint',
    name: 'NFT mint',
    note: 'Create a new NFT',
    done: 'NFT minted',
    one: 'NFT mint',
    many: 'NFT mints',
  },
];
/** Only our Stellar run packs many hits into one transaction. Minting needs our own program on Solana, which is not there yet. */
export const fits = (chain, id) => (id === 'hits' ? !!chain.xlm : !(chain.svm && id === 'mint'));
/** Whether a real run is possible. Our contract is not on the chains marked `bare`, so they can only send coins. */
export const can = (chain, id) => fits(chain, id) && (!chain.bare || id === 'send');
export const actionsOf = (chain) => ACTIONS.filter((a) => can(chain, a.id));
export const actionOf = (id) => ACTIONS.find((a) => a.id === id);
