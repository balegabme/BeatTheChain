// The small part of Stellar's binary format (XDR) that this app writes, plus addresses. All numbers are big-endian.
import { sha256 } from 'viem';

export const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
export const text = (s) => new TextEncoder().encode(s);
export const hash = (bytes) => sha256(bytes, 'bytes');

export const int = (n) => {
  const v = new DataView(new ArrayBuffer(4));
  v.setUint32(0, n);
  return new Uint8Array(v.buffer);
};
export const long = (n) => {
  const v = new DataView(new ArrayBuffer(8));
  v.setBigInt64(0, BigInt(n));
  return new Uint8Array(v.buffer);
};
/** Variable-length bytes: the length, the data, then zeros up to a multiple of 4. */
export const blob = (bytes) => concat(int(bytes.length), bytes, new Uint8Array((4 - (bytes.length % 4)) % 4));
export const list = (items) => concat(int(items.length), ...items);

// Addresses: base32 of a version byte, the public key and a CRC16 checksum.
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const ACCOUNT = 6 << 3;
function crc(bytes) {
  let c = 0;
  for (const b of bytes) {
    c ^= b << 8;
    for (let i = 0; i < 8; i++) c = (c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1) & 0xffff;
  }
  return [c & 255, c >> 8];
}
export function encodeAddress(publicKey) {
  const body = [ACCOUNT, ...publicKey];
  let bits = 0;
  let n = 0;
  let out = '';
  for (const b of [...body, ...crc(body)]) {
    bits = ((bits << 8) | b) & 0xffff;
    n += 8;
    while (n >= 5) {
      n -= 5;
      out += ABC[(bits >> n) & 31];
    }
  }
  return out;
}
export function decodeAddress(address) {
  if (!/^G[A-Z2-7]{55}$/.test(address)) throw new Error('Bad address');
  let bits = 0;
  let n = 0;
  const out = [];
  for (const c of address) {
    bits = ((bits << 5) | ABC.indexOf(c)) & 0xffff;
    n += 5;
    if (n >= 8) {
      n -= 8;
      out.push((bits >> n) & 255);
    }
  }
  const key = new Uint8Array(out.slice(1, 33));
  if (encodeAddress(key) !== address) throw new Error('Bad address');
  return key;
}

export const account = (address) => concat(int(0), decodeAddress(address));
/** An asset is null for XLM, or { code, issuer }. */
export function asset(a) {
  if (!a) return int(0);
  const size = a.code.length <= 4 ? 4 : 12;
  const code = new Uint8Array(size);
  code.set(text(a.code));
  return concat(int(size === 4 ? 1 : 2), code, account(a.issuer));
}
/** A pool of XLM and one other asset. The id is the hash of its settings. */
export const pool = (a) => concat(int(0), asset(null), asset(a), int(30));

const op = (type, body) => (source) =>
  concat(source ? concat(int(1), account(source)) : int(0), int(type), body);
export const createAccount = (to, amount) => op(0, concat(account(to), long(amount)));
export const payment = (to, amount, a = null) => op(1, concat(account(to), asset(a), long(amount)));
export const trust = (a, limit) => op(6, concat(asset(a), long(limit)));
export const trustPool = (a, limit) => op(6, concat(int(3), pool(a), long(limit)));
export const merge = (to) => op(8, account(to));
export const setData = (name, value) =>
  op(10, concat(blob(text(name)), value === null ? int(0) : concat(int(1), blob(text(value)))));
export const swap = (from, amount, to, into, least = 1n) =>
  op(13, concat(asset(from), long(amount), account(to), asset(into), long(least), int(0)));
export const deposit = (a, xlm, other) =>
  op(22, concat(hash(pool(a)), long(xlm), long(other), int(1), int(100), int(100), int(1)));

/** The part of a transaction that gets signed. `operations` are already encoded. */
export const transaction = ({ source, fee, sequence, until, operations }) =>
  concat(
    account(source),
    int(fee),
    long(sequence),
    int(1),
    long(0),
    long(until),
    int(0),
    list(operations),
    int(0),
  );
export const TX = int(2); // envelope type
