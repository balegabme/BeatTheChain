// Serves public/ from memory, compressed, with an ETag so an unchanged file is not sent twice.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.join(import.meta.dirname, '../../public');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};
const PACKED = new Set(['.woff2']); // already compressed

const saved = new Map(); // path -> { changed, type, etag, plain, zipped }

function load(file) {
  const info = fs.statSync(file, { throwIfNoEntry: false });
  if (!info?.isFile()) return null;
  const old = saved.get(file);
  if (old?.changed === info.mtimeMs) return old;
  const plain = fs.readFileSync(file);
  const kind = path.extname(file);
  const entry = {
    changed: info.mtimeMs,
    type: TYPES[kind] ?? 'application/octet-stream',
    etag: `"${crypto.createHash('sha256').update(plain).digest('base64url').slice(0, 22)}"`,
    plain,
    zipped: PACKED.has(kind) ? null : zlib.gzipSync(plain, { level: 9 }),
  };
  saved.set(file, entry);
  return entry;
}

/** Returns false when there is no such file. */
export function serveFile(req, res, pathname) {
  const file = path.join(ROOT, pathname === '/' ? 'index.html' : pathname);
  const entry = file.startsWith(ROOT + path.sep) && !file.includes('\0') && load(file);
  if (!entry) return false;
  const headers = {
    'content-type': entry.type,
    'cache-control': 'no-cache', // ask every time, and get a 304 when nothing changed
    etag: entry.etag,
    vary: 'accept-encoding',
  };
  if (req.headers['if-none-match'] === entry.etag) {
    res.writeHead(304, headers).end();
    return true;
  }
  const zip = entry.zipped && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
  if (zip) headers['content-encoding'] = 'gzip';
  const body = zip ? entry.zipped : entry.plain;
  res.writeHead(200, { ...headers, 'content-length': body.length });
  res.end(req.method === 'HEAD' ? undefined : body);
  return true;
}
