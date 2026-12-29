// Puts the contract on an EVM chain, at the same address everywhere.
import fs from 'node:fs';
import path from 'node:path';
import { concat, createPublicClient, formatUnits, getContractAddress, http, keccak256, zeroHash } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import * as evm from '../../src/chains/evm/evm.js';
import { root } from './save.js';

export const FACTORY = '0x4e59b44847b379578588920cA78FbF26c0B4956C'; // the usual shared CREATE2 deployer
export const code = JSON.parse(
  fs.readFileSync(path.join(root, 'artifacts/contracts/Arena.sol/Arena.json'), 'utf8'),
).bytecode;
export const arena = getContractAddress({ opcode: 'CREATE2', from: FACTORY, salt: zeroHash, bytecode: code });
export const initData = concat([zeroHash, code]);

export async function deployEvm(chain, key) {
  const c = createPublicClient({ transport: http(chain.rpc) });
  const account = privateKeyToAccount(key);
  const has = async () => (await c.getCode({ address: arena }))?.length > 2;
  if (await has()) return 'already there';
  const est = await c.estimateGas({ account: account.address, to: FACTORY, data: initData });
  const gas = (est * BigInt(chain.gasPad ?? 115)) / 100n;
  const gasPrice = ((await c.getGasPrice()) * 3n) / 2n;
  const nonce = await c.getTransactionCount({ address: account.address });
  const before = await evm.balance(chain, account.address);
  const raw = await account.signTransaction({
    type: 'legacy',
    chainId: chain.id,
    nonce,
    gas,
    gasPrice,
    to: FACTORY,
    data: initData,
  });
  await evm.confirm(chain, { raw, hash: keccak256(raw), from: account.address, nonce }, { sync: true });
  for (let i = 0; i < 10 && !(await has()); i++) await new Promise((r) => setTimeout(r, 1000));
  if (!(await has())) throw new Error('No code at the address');
  return `deployed, gas ${est}, cost ${formatUnits(before - (await evm.balance(chain, account.address)), 18)} ${chain.symbol}`;
}
