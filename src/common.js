export const RUN_MS = 10_000;
export const GIVE_UP_MS = 60_000;
const ANSWER_MS = 15_000; // how long one request may take
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null;
};
export const b64 = (bytes) => btoa(String.fromCharCode(...bytes));
export const unb64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
export const maxTx = (chain) => Math.min(120, Math.max(4, Math.ceil(RUN_MS / chain.fastMs) + 2));

let rpcId = 0;
/** The request got lost or the server was busy, so the same one may be sent again. */
export const lost = (e) => /fetch|network|load failed|answered (429|5)|too many/i.test(e.message);
/** Solana's public server drops requests when it is busy. Reads outside the race can wait and ask again. */
const PATIENT = /^get(Balance|LatestBlockhash|MinimumBalance|AccountInfo|MultipleAccounts|TokenAccount)/;
export async function rpc(url, method, params = [], timeout) {
  for (let i = 0; ; i++) {
    try {
      return await once(url, method, params, timeout);
    } catch (e) {
      if (i === 3 || !PATIENT.test(method) || !lost(e)) throw e;
      await sleep(600 * 2 ** i);
    }
  }
}
async function once(url, method, params, timeout = ANSWER_MS) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params }),
    signal: AbortSignal.timeout(timeout),
  }).catch((e) => {
    throw e.name === 'TimeoutError' ? new Error('Network timeout') : e;
  });
  let body;
  try {
    body = await res.json();
  } catch {
    throw new Error(`RPC answered ${res.status}`);
  }
  if (body.error || !('result' in body))
    throw new Error(
      (typeof body.error === 'string' ? body.error : body.error?.message) || `RPC answered ${res.status}`,
    );
  return body.result;
}
