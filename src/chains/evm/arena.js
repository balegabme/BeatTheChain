// Our contract with the game, the swap and the mint (contracts/Arena.sol).
import { encodeFunctionData, parseAbi, parseEther, toEventSelector } from 'viem';
import { read } from './rpc.js';
import { ARENA } from '../deployed.js';

const arenaAbi = parseAbi([
  'function join()',
  'function attack()',
  'function mint() returns (uint256)',
  'function swap(bool,uint256,uint256) returns (uint256)',
  'function players(address) view returns (uint32,uint32,uint32,uint32,uint64,bool)',
]);
export const encodeArena = (functionName, args) => encodeFunctionData({ abi: arenaAbi, functionName, args });
export const JOIN = encodeArena('join');
/** Joined at deployment, so the price of an action is known before a player has a wallet with coins. */
export const DEMO = '0x00000000000000000000000000000000DeaDBeef';
export const CALLS = {
  game: {
    data: () => encodeArena('attack'),
    event: toEventSelector('Attack(address,uint256,uint256,uint256)'),
  },
  // Back and forth, so the wallet never runs out of either token.
  swap: {
    data: (i) => encodeArena('swap', [i % 2 === 0, parseEther('10'), 1n]),
    event: toEventSelector('Swap(address,bool,uint256,uint256)'),
  },
  mint: { data: () => encodeArena('mint'), event: toEventSelector('Transfer(address,address,uint256)') },
};

/** Whether a wallet has done its setup, the last value that `players` returns. */
export async function joined(chain, address) {
  const data = await read(chain, ARENA, encodeArena('players', [address]));
  return BigInt(`0x${data.slice(-64)}`) === 1n;
}
