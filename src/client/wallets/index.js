// Pays for a run with a wallet extension. Each kind of chain has its own way to find wallets and to ask them.
// The code for each kind is loaded on the payment screen, so the start page stays light.

/**
 * @typedef {object} Wallet
 * @property {string} name
 * @property {string} [icon] a data: address
 * @property {boolean} [website] whether it opens a window of its own site
 * @property {(chain: object, to: string, value: bigint, page: Page) => Promise<string>} pay
 *   asks the player to approve and returns the hash
 *
 * @typedef {object} Page what a wallet may do on the page while it pays
 * @property {(from: string) => void} onAccount gets the paying address before the payment
 * @property {(text: string) => void} say tells the player what to do next
 * @property {(name: string) => Promise<void>} click shows a button and waits until the player clicks it
 * @property {() => boolean} open whether the player is still on the payment screen
 */

const KINDS = {
  evm: {
    load: () => import('./evm.js'),
    known: [
      { name: 'MetaMask', url: 'https://metamask.io/download' },
      { name: 'Rabby', url: 'https://rabby.io' },
    ],
  },
  solana: {
    load: () => import('./solana.js'),
    known: [
      { name: 'Phantom', url: 'https://phantom.com/download' },
      { name: 'Solflare', url: 'https://solflare.com/download' },
    ],
  },
  stellar: {
    load: () => import('./stellar.js'),
    known: [{ name: 'Varial', url: 'https://varialwallet.com' }],
  },
};
const kind = (chain) => KINDS[chain.svm ? 'solana' : chain.xlm ? 'stellar' : 'evm'];

/** @returns {Promise<Wallet[]>} the wallets in this browser that can pay on `chain` */
export const walletsFor = async (chain) => (await kind(chain).load()).find();
/** Well-known wallets for `chain`, as { name, url }. */
export const walletsToGet = (chain) => kind(chain).known;
