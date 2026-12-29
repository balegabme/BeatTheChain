// Starts the web server: npm start, then http://localhost:4180
import http from 'node:http';
import path from 'node:path';
import { CHAINS, LOCAL } from '../src/chains.js';
import { makeFaucet } from './faucet.js';
import { openResults } from './results.js';
import { makeHandler } from './routes.js';

const PORT = Number(process.env.PORT || 4180);
const DEV = process.env.DEV === '1'; // adds the local Hardhat chain
const RESULTS =
  process.env.RESULTS ||
  path.join(import.meta.dirname, '../data', DEV ? 'dev-results.jsonl' : 'results.jsonl');

const chains = DEV ? [...CHAINS, LOCAL] : CHAINS;
const handler = makeHandler({
  dev: DEV,
  chains,
  faucet: makeFaucet(chains),
  results: openResults(RESULTS, chains, { withFirst: !DEV }),
});
http.createServer(handler).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`));
