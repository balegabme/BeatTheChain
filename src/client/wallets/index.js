// Pays for a run with a wallet extension. Each kind of chain has its own way to find wallets and to ask them.
import * as evm from './evm.js';
import * as solana from './solana.js';
import * as stellar from './stellar.js';

/**
 * @typedef {object} Wallet
 * @property {string} name
 * @property {(chain: object, to: string, value: bigint, page: Page) => Promise<string>} pay
 *   asks the player to approve and returns the hash
 *
 * @typedef {object} Page what a wallet may do on the page while it pays
 * @property {(from: string) => void} onAccount gets the paying address before the payment
 * @property {(text: string) => void} say tells the player what to do next
 * @property {() => boolean} open whether the player is still on the payment screen
 */

const kind = (chain) => (chain.svm ? solana : chain.xlm ? stellar : evm);

/** @returns {Promise<Wallet[]>} the wallets in this browser that can pay on `chain` */
export const walletsFor = (chain) => kind(chain).find();
export const usualWallet = (chain) => kind(chain).USUAL;
