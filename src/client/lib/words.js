// How the page writes times, counts and text from outside.
export const wait = (ms) =>
  ms < 999.5 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(ms < 9950 ? 1 : 0)} s`;
export const minutes = (ms) => {
  const n = Math.ceil(ms / 60_000);
  return n === 1 ? '1 minute' : `${n} minutes`;
};
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export const some = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
