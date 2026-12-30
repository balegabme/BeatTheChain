// Saved runs: read at the start, checked and appended when a browser sends a new one.
import fs from 'node:fs';
import path from 'node:path';
import { ACTIONS, actionOf, can } from '../chains/actions.js';
import { isHash, median, verify } from '../chains/engine.js';
import { packs } from '../chains/util.js';
import { HttpError } from './http-error.js';

const FIRST_RESULTS = path.join(import.meta.dirname, 'first-results.jsonl');
const LONGEST_WAIT_MS = 70_000;
const MOST_TRANSACTIONS = 200;
const MOST_PACKED = 12; // one per ledger, and a run sees three ledgers
const RUNS_FOR_CURVE = 500;

const readRows = (file) =>
  fs.existsSync(file)
    ? fs
        .readFileSync(file, 'utf8')
        .split('\n')
        .filter(Boolean)
        .flatMap((line) => {
          try {
            return [JSON.parse(line)];
          } catch {
            console.error(`Skipped a damaged line in ${path.basename(file)}`);
            return [];
          }
        })
    : [];
const hashesOf = (row) => row.hashes ?? [row.firstHash];

/** Whether a run sent by a browser has the right shape. Says nothing about whether it happened. */
export function wellFormed(run, chain) {
  if (!chain || !actionOf(run.action) || !can(chain, run.action)) return false;
  const { waits, hashes, taps, medianMs } = run;
  if (!Array.isArray(waits) || !Array.isArray(hashes)) return false;
  const packed = packs(chain);
  if (!waits.length || waits.length !== hashes.length) return false;
  if (waits.length > (packed ? MOST_PACKED : MOST_TRANSACTIONS)) return false;
  if (!waits.every((ms) => Number.isFinite(ms) && ms > 0 && ms < LONGEST_WAIT_MS)) return false;
  if (!hashes.every((h) => isHash(chain, h)) || new Set(hashes).size !== hashes.length) return false;
  if (!Number.isInteger(taps) || taps < 0 || taps >= 1000) return false;
  // Payments wait in the page before their transaction leaves, so their median is at least the shortest wait.
  return (
    !packed || (Number.isFinite(medianMs) && medianMs >= Math.min(...waits) && medianMs < LONGEST_WAIT_MS)
  );
}

/** `file` takes the new rows. `withFirst` adds our own runs, so a fresh copy has something to compare with.
 * `check` asks the chain whether the transactions happened. */
export function openResults(file, chains, { withFirst, check = verify }) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const rows = readRows(file);
  const seen = new Set(rows.flatMap(hashesOf));
  if (withFirst) {
    const first = readRows(FIRST_RESULTS).filter((r) => !seen.has(r.firstHash));
    rows.unshift(...first);
    for (const r of first) seen.add(r.firstHash);
  }

  /** Runs, median and the latest waits for every chain and action. */
  function summary() {
    return chains.map((chain) => ({
      chainId: chain.id,
      actions: Object.fromEntries(
        ACTIONS.map(({ id }) => {
          const waits = rows
            .filter((r) => r.chainId === chain.id && (r.action ?? 'send') === id)
            .map((r) => r.medianMs);
          return [id, { runs: waits.length, medianMs: median(waits), all: waits.slice(-RUNS_FOR_CURVE) }];
        }),
      ),
    }));
  }

  /**
   * Stores a run after the chain has confirmed its transactions: all of them on Stellar, else the first, middle and last.
   * The waits are what the browser reports.
   */
  async function save(run) {
    const chain = chains.find((c) => c.id === run?.chainId);
    if (!chain || !wellFormed(run, chain)) throw new HttpError(400, 'Bad result');
    const { hashes, waits, action } = run;
    const [firstHash] = hashes;
    if (hashes.some((h) => seen.has(h))) throw new HttpError(400, 'Already saved');
    for (const h of hashes) seen.add(h); // before the first await, so sending it twice at once cannot store it twice
    const packed = packs(chain);
    let counted;
    try {
      const sample = packed ? hashes : [...new Set([firstHash, hashes[hashes.length >> 1], hashes.at(-1)])];
      counted = await check(chain, sample, action);
    } catch (e) {
      for (const h of hashes) seen.delete(h);
      throw e;
    }
    const row = {
      at: new Date().toISOString(),
      chainId: chain.id,
      action,
      medianMs: packed ? run.medianMs : median(waits),
      count: waits.length,
      taps: packed ? counted : run.taps,
      hashes,
      ...(run.script === true && { script: true }),
    };
    rows.push(row);
    fs.appendFileSync(file, JSON.stringify(row) + '\n');
  }
  return { summary, save };
}
