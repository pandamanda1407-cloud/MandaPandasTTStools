import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createDownloadHandler } from './downloads.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILES = new Map([
  ['/overlay', ['overlay.html', 'text/html; charset=utf-8']],
  ['/overlay.js', ['overlay.js', 'text/javascript; charset=utf-8']],
  ['/tree-renderer.js', ['tree-renderer.js', 'text/javascript; charset=utf-8']],
  ['/assets/tree.png', ['assets/tree.png', 'image/png']],
  ['/assets/lights.json', ['assets/lights.json', 'application/json; charset=utf-8']],
]);
export const DEFAULT_CAPTURE_SNAPSHOT = Object.freeze({
  settings: { gift: { id: '5655', name: 'Rose', coins: 1, image: '' }, quantity: 100,
    autoReset: false, showText: true, font: 'clean', textColor: '#fff7ec', textSize: 32 },
  goal: { count: 0, target: 100, remaining: 100, progress: 0, complete: false, cycle: 1, resetAt: null, queued: 0 },
});

function integer(value, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new TypeError('Invalid capture state.');
  return value;
}

/** Select only the fields used to render the tree. Credentials and usernames never enter relay state. */
export function validateCaptureSnapshot(input) {
  if (!input || typeof input !== 'object' || !input.settings || !input.goal) throw new TypeError('Invalid capture state.');
  const s = input.settings;
  const g = input.goal;
  const gift = s.gift;
  if (!gift || typeof gift !== 'object' || typeof gift.id !== 'string' || !/^\d{1,40}$/.test(gift.id)
      || typeof gift.name !== 'string' || !gift.name.trim() || gift.name.length > 120
      || /[\u0000-\u001f]/.test(gift.name)) throw new TypeError('Invalid capture state.');
  const image = gift.image ?? '';
  if (typeof image !== 'string' || image.length > 4096 || (image && !/^https:\/\//i.test(image))) throw new TypeError('Invalid capture state.');
  const quantity = integer(s.quantity, 1, 1_000_000);
  const count = integer(g.count, 0, quantity);
  if (typeof s.autoReset !== 'boolean' || typeof s.showText !== 'boolean'
      || typeof s.font !== 'string' || !/^[a-z][a-z0-9-]{0,31}$/.test(s.font)
      || typeof s.textColor !== 'string' || !/^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(s.textColor)) {
    throw new TypeError('Invalid capture state.');
  }
  return {
    settings: { gift: { id: gift.id, name: gift.name.trim(), coins: integer(gift.coins, 0, 10_000_000), image },
      quantity, autoReset: s.autoReset, showText: s.showText, font: s.font,
      textColor: s.textColor, textSize: integer(s.textSize, 12, 120) },
    goal: { count, target: quantity, remaining: quantity - count, progress: count / quantity,
      complete: count >= quantity, cycle: integer(g.cycle, 1, Number.MAX_SAFE_INTEGER),
      resetAt: g.resetAt === null ? null : integer(g.resetAt, 0, Number.MAX_SAFE_INTEGER),
      queued: integer(g.queued, 0, Number.MAX_SAFE_INTEGER) },
  };
}

function validateProof(sync) {
  if (!sync || typeof sync.sessionId !== 'string' || !/^[a-zA-Z0-9_-]{16,100}$/.test(sync.sessionId)
      || typeof sync.nonce !== 'string' || !/^[a-zA-Z0-9_-]{16,100}$/.test(sync.nonce)) throw new TypeError('Invalid sync receipt.');
  return { sessionId: sync.sessionId, sequence: integer(sync.sequence, 1, Number.MAX_SAFE_INTEGER), nonce: sync.nonce };
}

function authenticated(req, key) {
  const expected = Buffer.from(`Bearer ${key}`);
  const received = Buffer.from(String(req.headers.authorization || ''));
  return expected.length === received.length && timingSafeEqual(expected, received);
}

function json(res, status, value, head = false) {
  const bytes = Buffer.from(JSON.stringify(value));
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': bytes.length });
  res.end(head ? undefined : bytes);
}

async function bodyJson(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw Object.assign(new Error(), { status: 415 });
  const limit = 32768;
  if (Number(req.headers['content-length']) > limit) throw Object.assign(new Error(), { status: 413 });
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error(), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw Object.assign(new Error(), { status: 400 }); }
}

export async function createCaptureRelay({ writeKey, publicDir = path.resolve(HERE, '../public'), port = 0, host = '127.0.0.1', downloadOptions = {} } = {}) {
  if (typeof writeKey !== 'string' || writeKey.length < 32 || /[\r\n]/.test(writeKey)) throw new TypeError('A private capture write key of at least 32 characters is required.');
  const publicRoot = await realpath(publicDir);
  const downloads = createDownloadHandler({ ...downloadOptions, writeKey, publicDir: publicRoot });
  let snapshot = structuredClone(DEFAULT_CAPTURE_SNAPSHOT);
  let receipt = null;
  let syncedAt = null;
  const sessions = new Map();
  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    if (receipt) res.setHeader('X-Twinkle-Sync', receipt.nonce);
    try {
      const pathname = (req.url || '').split('?')[0];
      if (await downloads.handle(req, res, pathname)) return;
      if (pathname === '/api/sync') {
        if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
        if (!authenticated(req, writeKey)) return json(res, 401, { error: 'Unauthorized.' });
        const body = await bodyJson(req);
        const nextSnapshot = validateCaptureSnapshot(body);
        const nextReceipt = validateProof(body.sync);
        const prior = sessions.get(nextReceipt.sessionId);
        if (prior !== undefined && nextReceipt.sequence <= prior) return json(res, 409, { error: 'Stale sync request.' });
        sessions.delete(nextReceipt.sessionId);
        sessions.set(nextReceipt.sessionId, nextReceipt.sequence);
        while (sessions.size > 64) sessions.delete(sessions.keys().next().value);
        snapshot = nextSnapshot;
        receipt = nextReceipt;
        syncedAt = Date.now();
        res.setHeader('X-Twinkle-Sync', receipt.nonce);
        return json(res, 200, { ok: true, receipt });
      }
      if (!['GET', 'HEAD'].includes(req.method)) return json(res, 405, { error: 'Read-only capture source.' });
      if (pathname === '/api/overlay') return json(res, 200, snapshot, req.method === 'HEAD');
      if (pathname === '/health') return json(res, 200, { ok: true, app: 'twinkle-capture', syncedAt }, req.method === 'HEAD');
      const resource = FILES.get(pathname);
      if (!resource) return json(res, 404, { error: 'Not found.' }, req.method === 'HEAD');
      const filename = await realpath(path.join(publicRoot, resource[0]));
      if (!filename.startsWith(`${publicRoot}${path.sep}`)) return json(res, 404, { error: 'Not found.' });
      const bytes = await readFile(filename);
      res.writeHead(200, { 'Content-Type': resource[1], 'Content-Length': bytes.length });
      res.end(req.method === 'HEAD' ? undefined : bytes);
    } catch (error) {
      if (!res.headersSent) json(res, error.status || (error instanceof TypeError ? 400 : error.code === 'ENOENT' ? 404 : 500), { error: 'The capture request could not be completed.' });
      else res.end();
    }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); });
  return { port: server.address().port, url: `http://${host}:${server.address().port}`,
    getSnapshot: () => structuredClone(snapshot),
    close: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections?.(); }) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  createCaptureRelay({ writeKey: process.env.CAPTURE_WRITE_KEY, port: Number(process.env.PORT || 10000), host: '0.0.0.0' })
    .then(() => { console.log('Twinkle capture relay is ready.'); })
    .catch(() => { console.error('The capture relay could not start. Check its private configuration.'); process.exitCode = 1; });
}
