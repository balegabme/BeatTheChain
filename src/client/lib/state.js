// What the server told us. Other files read these, and change them only through the functions here.
import { CHAINS } from '../../chains/list.js';

export let chains = CHAINS;
export let board = [];
export const setChains = (list) => {
  chains = list;
};
export const setBoard = (list) => {
  board = list;
};
export const stats = (id, act) =>
  board.find((b) => b.chainId === id)?.actions[act] ?? { runs: 0, medianMs: null, all: [] };
