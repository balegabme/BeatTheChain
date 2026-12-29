// What the server answers: the page, saved runs, the faucet, and what the chains look like right now.
import { actionOf, can, fits } from '../chains/actions.js';
import { CHAINS } from '../chains/list.js';
import { isHash } from '../chains/engine.js';
import { blockOf } from './mainnet/block.js';
import { makeLimits } from './limits.js';
import { price } from './mainnet/price.js';
import { serveFile } from './static.js';
import { traffic } from './mainnet/traffic.js';

const MOST_BODY = 64 * 1024;
const SAVES_AN_HOUR = 60; // for one visitor

/** A failure with a status and a text the page may show. */
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
/** Turns a failure in `work` into an HttpError. Without `message` the reason itself is shown. */
const orFail = (status, work, message) =>
  work.catch((e) => {
    throw new HttpError(status, message ?? e.shortMessage ?? e.message);
  });

async function readJson(req) {
  // Other sites cannot send this type without our permission, so they cannot empty the faucet through a visitor's browser.
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new HttpError(415, 'Send JSON');
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > MOST_BODY) throw new HttpError(413, 'Too big');
    parts.push(part);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(parts));
  } catch {
    /* handled below, together with JSON that is no object */
  }
  if (!body || typeof body !== 'object') throw new HttpError(400, 'Bad request');
  return body;
}

const sendJson = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  // Amounts of coins are bigints, which JSON does not know.
  res.end(JSON.stringify(body, (_, v) => (typeof v === 'bigint' ? String(v) : v)));
};

const chainFrom = (query, list) => {
  const chain = list.find((c) => c.id === Number(query.get('chain')));
  if (!chain) throw new HttpError(404, 'Unknown chain');
  return chain;
};

function makeRoutes({ dev, chains, faucet, results }) {
  const saves = makeLimits({ perVisitor: SAVES_AN_HOUR });
  const allResults = () => ({ dev, chains: results.summary() });
  return {
    'GET /api/results': allResults,
    'POST /api/results': async ({ body, ip }) => {
      try {
        saves.take(ip, body.chainId);
      } catch (e) {
        throw new HttpError(429, e.message);
      }
      await orFail(400, results.save(body));
      return allResults();
    },
    'GET /api/traffic': ({ query }) => traffic(Number(query.get('chain'))),
    'GET /api/block': ({ query }) => {
      const chain = chainFrom(query, chains);
      const hash = query.get('tx');
      if (!isHash(chain, hash)) throw new HttpError(404, 'Unknown transaction');
      return orFail(502, blockOf(chain, hash), 'The block could not be read');
    },
    'GET /api/price': ({ query }) => {
      const chain = chainFrom(query, CHAINS);
      const action = query.get('action');
      if (!actionOf(action) || !fits(chain, action)) throw new HttpError(404, 'Unknown action');
      return orFail(502, price(chain, action), 'The price could not be read');
    },
    'GET /api/free-runs': ({ ip }) =>
      Object.fromEntries(chains.map((chain) => [chain.id, faucet.nextRun(chain.id, ip)])),
    'GET /api/faucet': async ({ query, ip }) => {
      const chain = chainFrom(query, chains);
      const action = query.get('action') ?? 'send';
      if (!actionOf(action) || !can(chain, action)) throw new HttpError(404, 'Unknown action');
      return { ...(await faucet.status(chain, action)), nextRunMs: faucet.nextRun(chain.id, ip) };
    },
    'POST /api/faucet': async ({ body, ip }) => {
      const { chainId, address, action } = body;
      return { ok: true, hash: await orFail(400, faucet.drip(chainId, address, ip, action)) };
    },
  };
}

/** Behind a proxy every request comes from the proxy, which adds the visitor's address at the end of a header. */
const visitorOf = (req, proxied) =>
  (proxied && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress;

async function handle(routes, req, res, ip) {
  let url;
  let pathname;
  try {
    url = new URL(req.url, 'http://localhost');
    pathname = decodeURIComponent(url.pathname);
  } catch {
    throw new HttpError(400, 'Bad request');
  }
  const route = Object.hasOwn(routes, `${req.method} ${pathname}`) && routes[`${req.method} ${pathname}`];
  if (route) {
    const body = req.method === 'POST' ? await readJson(req) : null;
    return sendJson(res, 200, await route({ query: url.searchParams, body, ip }));
  }
  const reading = req.method === 'GET' || req.method === 'HEAD';
  if (!reading || !serveFile(req, res, pathname)) throw new HttpError(404, 'Not found');
}

/** The function an http server calls for every request. */
export function makeHandler(parts) {
  const routes = makeRoutes(parts);
  return (req, res) =>
    handle(routes, req, res, visitorOf(req, parts.proxied)).catch((e) => {
      if (!(e instanceof HttpError)) console.error(e);
      if (res.headersSent) return res.destroy();
      sendJson(res, e.status ?? 500, { error: e.status ? e.message : 'Server error' });
    });
}
