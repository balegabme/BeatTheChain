// Pays for the free runs: one wallet per kind of chain, which also gets the leftovers back.
import fs from 'node:fs';
import path from 'node:path';
import { generatePrivateKey } from 'viem/accounts';
import { actionOf, can } from '../chains/actions.js';
import { addressOf, balance, friendbot, isAddress, quote, send, sleep } from '../chains/engine.js';
import { makeFreeRuns } from './free-runs.js';
import { HttpError } from './http-error.js';

const file = path.join(import.meta.dirname, '../../data', 'faucet-keys.json');
export function faucetKeys() {
  const saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const keys = { ...saved };
  for (const kind of ['evm', 'svm', 'xlm']) keys[kind] ??= generatePrivateKey();
  if (Object.keys(keys).length > Object.keys(saved).length) {
    // Written next to the old file and then swapped in, so a crash while writing leaves the old file whole.
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.new`, JSON.stringify(keys), { mode: 0o600 });
    fs.renameSync(`${file}.new`, file);
  }
  return keys;
}
const RUNS_AN_HOUR = 200; // on one chain, for all visitors together
const FRESH_MS = 10_000; // how long the page may see the same balance
/** A fifth more than the price now, because it can rise before the run starts. */
const withMargin = (units) => (units * 6n) / 5n;

/** `freeRuns` is how many runs one visitor gets per hour on each chain. */
export function makeFaucet(chains, { freeRuns = 1 } = {}) {
  const keys = faucetKeys();
  const queue = new Map();
  const runs = makeFreeRuns({ perVisitor: freeRuns, perChain: RUNS_AN_HOUR });
  const cache = new Map();
  let starting = null;
  const keyFor = (c) => (c.svm ? keys.svm : c.xlm ? keys.xlm : keys.evm);
  async function status(chain, action = 'send') {
    const address = addressOf(chain, keyFor(chain));
    if (chain.ownFaucet === false) return { chainId: chain.id, address, ready: false };
    const hit = cache.get(chain.id + action);
    if (hit && Date.now() - hit.at < FRESH_MS) return hit.value;
    let value;
    for (let left = 2; !value; left--)
      try {
        // Stellar hands out test coins by itself, so a fresh copy of this app can race there right away.
        if (chain.xlm && !(await balance(chain, address)))
          await (starting ??= friendbot(chain, address).finally(() => {
            starting = null;
          }));
        const [q, b] = await Promise.all([quote(chain, address, action), balance(chain, address)]);
        const price = withMargin(q.total);
        value = { chainId: chain.id, address, ready: b > price * 2n, races: Number(b / price) };
      } catch (e) {
        // The node did not answer, so the balance is unknown and this is not remembered.
        if (!left) {
          console.error(`Faucet check on ${chain.name}: ${e.message}`);
          return { chainId: chain.id, address, ready: false, down: true };
        }
        await sleep(400);
      }
    cache.set(chain.id + action, { at: Date.now(), value });
    return value;
  }

  async function drip(chainId, to, ip, action = 'send') {
    const chain = chains.find((c) => c.id === chainId);
    if (
      !chain ||
      chain.ownFaucet === false ||
      !actionOf(action) ||
      !can(chain, action) ||
      typeof to !== 'string' ||
      !isAddress(chain, to)
    )
      throw new HttpError(400, 'Bad request');
    const takeBack = runs.count(chain.id, to, ip);
    // One payment at a time per chain, so transaction numbers never clash.
    const job = (queue.get(chain.id) ?? Promise.resolve())
      .catch(() => {})
      .then(async () => {
        const q = await quote(chain, to, action);
        const need = withMargin(q.total) - (await balance(chain, to));
        const paid = need > 0n ? await send(chain, keyFor(chain), to, need) : {};
        cache.clear();
        return paid.hash;
      });
    queue.set(
      chain.id,
      job.catch(() => {}).then(() => sleep(chain.settleMs ?? 0)),
    );
    return job.catch((e) => {
      takeBack();
      throw e;
    });
  }
  return { status, nextRun: runs.next, drip, keyFor };
}
