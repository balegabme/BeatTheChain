// Requests to public nodes and to Horizon.

export const get = async (url, body) => {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(12_000),
    ...(body && {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
};
export const call = async (url, method, params) => {
  const j = await get(url, { jsonrpc: '2.0', id: 1, method, params });
  if (j.error || j.result == null) throw new Error(j.error?.message ?? 'Empty answer');
  return j.result;
};
