// Starts the web server: npm start, then http://localhost:4180
import http from 'node:http';
import path from 'node:path';
import { CHAINS, LOCAL } from '../chains/list.js';
import { makeFaucet } from './faucet.js';
import { openResults } from './results.js';
import { traffic } from './mainnet/traffic.js';
import { makeHandler } from './routes.js';

const PORT = Number(process.env.PORT || 4180);
const HOST = process.env.HOST || '127.0.0.1'; // 0.0.0.0 lets other machines in
const DEV = process.env.DEV === '1'; // adds the local Hardhat chain
const FREE_RUNS = Number(process.env.FREE_RUNS || 1); // per visitor, chain and hour
const RESULTS =
  process.env.RESULTS ||
  path.join(import.meta.dirname, '../../data', DEV ? 'dev-results.jsonl' : 'results.jsonl');

const chains = DEV ? [...CHAINS, LOCAL] : CHAINS;
const handler = makeHandler({
  dev: DEV,
  proxied: process.env.PROXIED === '1', // set it only behind a proxy, or visitors can fake their address
  chains,
  faucet: makeFaucet(chains, { freeRuns: FREE_RUNS }),
  results: openResults(RESULTS, chains, { withFirst: !DEV }),
});
http.createServer(handler).listen(PORT, HOST, () => {
  console.log(`http://localhost:${PORT}`);
  traffic(CHAINS[0].id); // the first visitor sees this chain
});
