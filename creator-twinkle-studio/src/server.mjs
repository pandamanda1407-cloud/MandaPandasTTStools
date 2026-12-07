import http from 'node:http';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { readFile, realpath, stat } from 'node:fs/promises';

const ADMIN_FILES = new Set(['index.html', 'studio.css', 'studio.js', 'overlay.html', 'overlay.js', 'tree-renderer.js']);
const OVERLAY_FILES = new Set(['overlay.html', 'overlay.js', 'tree-renderer.js']);
const ASSET_EXTENSIONS = new Set(['.png', '.webp', '.jpg', '.jpeg', '.gif', '.svg', '.ico', '.woff', '.woff2', '.mp3', '.wav', '.ogg']);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg' };
const SECRET_KEY = /(?:api[_-]?key|token|password|cookie|session(?:id)?|authorization|credential)/i;

function clean(value, secrets = {}, depth = 0) {
  if (depth > 30) return null;
  if (typeof value === 'string') {
    let text = value;
    for (const [key, secret] of Object.entries(secrets)) {
      if (SECRET_KEY.test(key) && typeof secret === 'string' && secret.length > 3) text = text.replaceAll(secret, '[private]');
    }
    return text.replace(/\b((?:api[_-]?key|token|sessionid|authorization)=)[^\s&]+/gi, '$1[private]');
  }
  if (Array.isArray(value)) return value.map((item) => clean(item, secrets, depth + 1));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([key]) => !SECRET_KEY.test(key))
      .map(([key, item]) => [key, clean(item, secrets, depth + 1)]));
  }
  return value;
}

function setHeaders(res, { publicOverlay = false, instanceId } = {}) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'; connect-src 'self'; media-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  if (publicOverlay && instanceId) res.setHeader('X-Twinkle-Overlay-Instance', instanceId);
}

function json(res, status, payload, method = 'GET') {
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length });
  res.end(method === 'HEAD' ? undefined : body);
}

function failure(res, status, message, method) { json(res, status, { error: message }, method); }

function requestPath(req) {
  const raw = (req.url || '').split('?')[0];
  if (!raw.startsWith('/') || raw.startsWith('//')) return null;
  let decoded;
  try { decoded = decodeURIComponent(raw); } catch { return null; }
  if (decoded.includes('\\') || decoded.includes('\0') || decoded.split('/').some((piece) => piece === '..' || piece.startsWith('.'))) return null;
  return decoded;
}

async function readJson(req, limit = 32768) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) {
    throw Object.assign(new Error('Use a JSON request body.'), { status: 415 });
  }
  let length = 0;
  const chunks = [];
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limit) throw Object.assign(new Error('That request is too large.'), { status: 413 });
    chunks.push(chunk);
  }
  let value;
  try { value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
  catch { throw Object.assign(new Error('The request is not valid JSON.'), { status: 400 }); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw Object.assign(new Error('Use a JSON object.'), { status: 400 });
  }
  return value;
}

function authorized(req, token) {
  const expected = Buffer.from(`Bearer ${token}`);
  const actual = Buffer.from(String(req.headers.authorization || ''));
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

async function serveStatic(req, res, pathname, publicRoot, overlayOnly) {
  let relative = pathname === '/' ? (overlayOnly ? 'overlay.html' : 'index.html')
    : pathname === '/overlay' ? 'overlay.html' : pathname.slice(1);
  const allowed = overlayOnly ? OVERLAY_FILES : ADMIN_FILES;
  if (!allowed.has(relative) && relative !== 'assets/lights.json'
      && !(relative.startsWith('assets/') && ASSET_EXTENSIONS.has(path.extname(relative).toLowerCase()))) {
    return failure(res, 404, 'Not found.', req.method);
  }
  const requested = path.resolve(publicRoot, relative);
  if (!requested.startsWith(`${publicRoot}${path.sep}`)) return failure(res, 404, 'Not found.', req.method);
  try {
    const canonical = await realpath(requested);
    if (!canonical.startsWith(`${publicRoot}${path.sep}`) || !(await stat(canonical)).isFile()) {
      return failure(res, 404, 'Not found.', req.method);
    }
    const bytes = await readFile(canonical);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(canonical).toLowerCase()] || 'application/octet-stream', 'Content-Length': bytes.length });
    res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EISDIR') return failure(res, 404, 'Not found.', req.method);
    throw error;
  }
}

function listen(server, port, label) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      if (error.code === 'EADDRINUSE') reject(new Error(`The ${label} port ${port} is already in use. Close the other studio instance and try again.`));
      else reject(error);
    };
    server.once('error', onError);
    server.listen(port, '127.0.0.1', () => { server.removeListener('error', onError); resolve(server.address().port); });
  });
}

function closeHttp(server) {
  return new Promise((resolve) => {
    if (!server.listening) return resolve();
    server.close(resolve);
    server.closeAllConnections?.();
  });
}

/** Separate loopback listeners ensure the public tunnel cannot reach controls. */
export async function createStudioServer({ engine, live, tunnel, getSecrets = () => ({}),
  saveSecrets = async () => {}, publicDir, adminPort = 41742, overlayPort = 41743, onPersist } = {}) {
  if (!engine || !live || !tunnel || !publicDir) throw new TypeError('The studio needs an engine, live connection, tunnel, and public directory.');
  const publicRoot = await realpath(publicDir);
  const adminToken = randomBytes(32).toString('base64url');
  const overlayInstanceId = randomUUID();
  let adminOrigin;
  let overlayOrigin;
  let closing = false;
  let persistQueue = Promise.resolve();
  let secretQueue = Promise.resolve();
  const engineSnapshot = () => typeof engine.snapshot === 'function' ? engine.snapshot() : engine.snapshot;
  const secretSnapshot = async () => (await getSecrets()) || {};
  const adminState = async () => {
    const secrets = await secretSnapshot();
    return clean({ ...engineSnapshot(), connection: live.status, catalog: live.catalog,
      capture: { ...tunnel.state, hostname: tunnel.state.hostname || secrets.tunnelHostname || '' } }, secrets);
  };
  const saveSecretPatch = (patch) => {
    const nextSave = secretQueue.catch(() => {}).then(async () => {
      const previous = await secretSnapshot();
      const next = { ...previous, ...patch };
      await saveSecrets(next);
      return next;
    });
    secretQueue = nextSave;
    return nextSave;
  };

  const overlayServer = http.createServer(async (req, res) => {
    setHeaders(res, { publicOverlay: true, instanceId: overlayInstanceId });
    try {
      const pathname = requestPath(req);
      if (!pathname) return failure(res, 400, 'Invalid path.', req.method);
      if (!['GET', 'HEAD'].includes(req.method)) return failure(res, 405, 'This capture source is read-only.', req.method);
      if (pathname === '/health') return json(res, 200, { ok: true, app: 'twinkle-creator-studio', role: 'overlay' }, req.method);
      if (pathname === '/api/overlay') return json(res, 200, clean(engineSnapshot()), req.method);
      if (pathname.startsWith('/api/')) return failure(res, 404, 'Not found.', req.method);
      await serveStatic(req, res, pathname, publicRoot, true);
    } catch { if (!res.headersSent) failure(res, 500, 'The capture page could not be loaded.', req.method); else res.end(); }
  });

  const adminServer = http.createServer(async (req, res) => {
    setHeaders(res);
    try {
      const pathname = requestPath(req);
      if (!pathname) return failure(res, 400, 'Invalid path.', req.method);
      if (pathname === '/health' && ['GET', 'HEAD'].includes(req.method)) {
        return json(res, 200, { ok: true, app: 'twinkle-creator-studio', role: 'studio' }, req.method);
      }
      if (!pathname.startsWith('/api/')) {
        if (!['GET', 'HEAD'].includes(req.method)) return failure(res, 405, 'Method not allowed.', req.method);
        return await serveStatic(req, res, pathname, publicRoot, false);
      }
      if (!authorized(req, adminToken)) return failure(res, 401, 'Open the studio from the desktop app.', req.method);
      if (req.headers.origin && req.headers.origin !== adminOrigin) return failure(res, 403, 'This action must come from the local studio.', req.method);
      if (pathname === '/api/state' && req.method === 'GET') return json(res, 200, await adminState());
      // The embedded local preview shares the admin port and its authorization.
      if (pathname === '/api/overlay' && req.method === 'GET') return json(res, 200, clean(engineSnapshot()));
      if (req.method !== 'POST') return failure(res, 405, 'Method not allowed.', req.method);
      const body = await readJson(req);
      if (pathname === '/api/settings') {
        if (!body.patch || typeof body.patch !== 'object' || Array.isArray(body.patch)) return failure(res, 400, 'Choose the settings to update.');
        // Credentials belong in encrypted local storage, never engine state.
        if (Object.keys(body.patch).some((key) => SECRET_KEY.test(key))) return failure(res, 400, 'Connection credentials are saved separately from tree settings.');
        await engine.setSettings(body.patch, { resetGoal: body.resetGoal === true });
      } else if (pathname === '/api/reset') {
        await engine.reset();
      } else if (pathname === '/api/connect') {
        if (typeof body.username !== 'string' || !body.username.trim() || body.username.length > 100) return failure(res, 400, 'Enter the creator’s TikTok username.');
        // Persist the creator chosen in the connection form without restarting
        // the gift goal, and use the engine's validated, normalized username.
        await engine.setSettings({ username: body.username.trim() }, { resetGoal: false });
        const username = engineSnapshot().settings.username;
        let secrets = await secretSnapshot();
        if (Object.hasOwn(body, 'apiKey')) {
          if (typeof body.apiKey !== 'string' || body.apiKey.length > 8192) return failure(res, 400, 'The connection key is invalid.');
          secrets = await saveSecretPatch({ liveApiKey: body.apiKey.trim() });
        }
        await live.connect({ username, apiKey: secrets.liveApiKey || '' });
      } else if (pathname === '/api/disconnect') {
        await live.disconnect();
      } else if (pathname === '/api/catalog/refresh') {
        await live.refreshGifts({ force: true });
      } else if (pathname === '/api/capture/start') {
        if (body.mode !== 'hosted') return failure(res, 400, 'Use this studio’s configured capture connection.');
        // Destination and write credentials are private app configuration.
        // Never accept an arbitrary URL or key from the rendered controls.
        await tunnel.start();
      } else if (pathname === '/api/capture/stop') {
        await tunnel.stop();
      } else return failure(res, 404, 'Not found.');
      return json(res, 200, await adminState());
    } catch (error) {
      let secrets = {};
      try { secrets = await secretSnapshot(); } catch { /* Do not expose secret storage errors. */ }
      if (!res.headersSent) failure(res, error.status || (error instanceof TypeError || error instanceof RangeError ? 400 : 500),
        clean(error.message || 'That action could not be completed.', secrets), req.method);
      else res.end();
    }
  });

  for (const server of [adminServer, overlayServer]) {
    server.requestTimeout = 65000;
    server.headersTimeout = 10000;
    server.keepAliveTimeout = 5000;
  }
  let actualOverlayPort;
  let actualAdminPort;
  try {
    actualOverlayPort = await listen(overlayServer, overlayPort, 'capture');
    actualAdminPort = await listen(adminServer, adminPort, 'studio');
  } catch (error) {
    await Promise.all([closeHttp(adminServer), closeHttp(overlayServer)]);
    throw error;
  }
  adminOrigin = `http://127.0.0.1:${actualAdminPort}`;
  overlayOrigin = `http://127.0.0.1:${actualOverlayPort}`;
  const persist = () => {
    if (closing) return;
    tunnel.update?.(engineSnapshot());
    if (!onPersist) return;
    const state = typeof engine.exportState === 'function' ? engine.exportState() : engineSnapshot();
    persistQueue = persistQueue.then(() => onPersist(state)).catch(() => {
      // A persistence failure is observable locally without exposing paths/keys.
      live.emit?.('persistence-error', new Error('The latest goal could not be saved on this computer.'));
    });
  };
  engine.on?.('change', persist);
  const ticker = setInterval(() => { try { engine.tick?.(); } catch { /* Keep HTTP controls available if the timer fails. */ } }, 250);
  ticker.unref?.();
  return {
    adminUrl: `${adminOrigin}/#token=${adminToken}`,
    overlayLocalUrl: `${overlayOrigin}/overlay`, adminToken,
    ports: { admin: actualAdminPort, overlay: actualOverlayPort },
    async close() {
      if (closing) return;
      closing = true;
      clearInterval(ticker);
      engine.off?.('change', persist);
      try { await tunnel.stop(); }
      finally { await Promise.allSettled([closeHttp(adminServer), closeHttp(overlayServer), persistQueue, secretQueue]); }
    },
  };
}

export default createStudioServer;
