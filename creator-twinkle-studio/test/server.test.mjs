import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createStudioServer } from '../src/server.mjs';
import { GoalEngine } from '../src/goal-engine.mjs';

async function fixture(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'twinkle-server-test-'));
  const publicDir = path.join(directory, 'public');
  await mkdir(path.join(publicDir, 'assets'), { recursive: true });
  await Promise.all([
    writeFile(path.join(publicDir, 'index.html'), '<!doctype html><title>Studio</title>'),
    writeFile(path.join(publicDir, 'overlay.html'), '<!doctype html><meta name="twinkle-overlay" content="creator-v1">'),
    writeFile(path.join(publicDir, 'studio.js'), '// private control application'),
    writeFile(path.join(publicDir, 'studio.css'), 'body{}'),
    writeFile(path.join(publicDir, 'overlay.js'), '// read-only overlay'),
    writeFile(path.join(publicDir, 'tree-renderer.js'), '// renderer'),
    writeFile(path.join(publicDir, 'assets', 'tree.png'), 'png'),
    writeFile(path.join(publicDir, 'assets', 'lights.json'), '{"lights":[]}'),
    writeFile(path.join(directory, 'private.txt'), 'NEVER PUBLIC'),
  ]);
  const engine = new EventEmitter();
  let progress = 3;
  let settings = { username: 'creator', giftId: '5655', quantity: 100 };
  engine.snapshot = () => ({ settings: { ...settings }, goal: { count: progress, complete: false } });
  engine.exportState = () => ({ ...engine.snapshot(), dedup: ['persisted-event-id'] });
  engine.reset = () => { progress = 0; engine.emit('change'); };
  engine.setSettings = (patch, { resetGoal }) => { settings = { ...settings, ...patch }; if (resetGoal) progress = 0; engine.emit('change'); };
  engine.tick = () => {};
  const calls = [];
  const live = new EventEmitter();
  live.status = { status: 'disconnected', username: 'creator', message: '' };
  live.catalog = { gifts: [{ id: '5655', name: 'Rose', image: 'https://cdn.example.com/rose.png' }], source: 'cached' };
  live.connect = async (options) => { calls.push(['connect', options]); live.status = { status: 'connected', username: options.username }; };
  live.disconnect = async () => { calls.push(['disconnect']); };
  live.refreshGifts = async (options) => { calls.push(['refresh', options]); };
  const tunnel = { state: { status: 'stopped', url: null, temporary: false },
    async start(options) { calls.push(['tunnel', options]); this.state = { status: 'ready', url: 'https://tree.example.com/overlay', temporary: false }; },
    async stop() { this.state = { status: 'stopped', url: null, temporary: false }; } };
  let secrets = { liveApiKey: 'private-live-secret', tunnelToken: 'private-tunnel-secret', tunnelHostname: 'tree.example.com' };
  const persisted = [];
  const server = await createStudioServer({ engine, live, tunnel, publicDir, adminPort: 0, overlayPort: 0,
    getSecrets: () => ({ ...secrets }), saveSecrets: (next) => { secrets = next; }, onPersist: (state) => persisted.push(state) });
  t.after(async () => { await server.close(); await rm(directory, { recursive: true, force: true }); });
  const adminOrigin = new URL(server.adminUrl).origin;
  const overlayOrigin = new URL(server.overlayLocalUrl).origin;
  const api = (pathname, data) => fetch(`${adminOrigin}${pathname}`, { method: data === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${server.adminToken}`, Origin: adminOrigin, ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  return { directory, publicDir, server, engine, live, tunnel, calls, persisted, api, adminOrigin, overlayOrigin, secrets: () => secrets };
}

test('public overlay exposes only read-only capture resources and no controls', async (t) => {
  const f = await fixture(t);
  const page = await fetch(f.server.overlayLocalUrl);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /twinkle-overlay/);
  assert.ok(page.headers.get('x-twinkle-overlay-instance'));
  const state = await fetch(`${f.overlayOrigin}/api/overlay`).then((response) => response.json());
  assert.deepEqual(Object.keys(state).sort(), ['goal', 'settings']);
  assert.equal(state.goal.count, 3);
  for (const pathname of ['/api/state', '/studio.js', '/studio.css', '/index.html']) {
    assert.equal((await fetch(`${f.overlayOrigin}${pathname}`)).status, 404, pathname);
  }
  for (const pathname of ['/api/reset', '/api/connect', '/api/settings']) {
    assert.equal((await fetch(`${f.overlayOrigin}${pathname}`, { method: 'POST', body: '{}' })).status, 405, pathname);
  }
  assert.equal(f.engine.snapshot().goal.count, 3);
  assert.equal((await fetch(`${f.overlayOrigin}/assets/tree.png`)).status, 200);
  assert.equal((await fetch(`${f.overlayOrigin}/assets/lights.json`)).status, 200);
});

test('admin API requires its random bearer token and rejects cross-origin actions', async (t) => {
  const f = await fixture(t);
  assert.match(f.server.adminUrl, /#token=[A-Za-z0-9_-]{40,}/);
  assert.equal((await fetch(`${f.adminOrigin}/api/state`)).status, 401);
  assert.equal((await fetch(`${f.adminOrigin}/api/reset`, { method: 'POST',
    headers: { Authorization: `Bearer ${f.server.adminToken}`, Origin: 'https://attacker.example.com', 'Content-Type': 'application/json' }, body: '{}' })).status, 403);
  const state = await f.api('/api/state').then((response) => response.json());
  assert.deepEqual(Object.keys(state).sort(), ['capture', 'catalog', 'connection', 'goal', 'settings']);
  assert.equal(state.connection.status, 'disconnected');
  assert.equal(state.capture.hostname, 'tree.example.com');
  assert.equal(Object.hasOwn(state.capture, 'token'), false);
  assert.equal(Object.hasOwn(state.capture, 'tunnelToken'), false);
  assert.equal(JSON.stringify(state).includes('private-'), false);
});

test('settings and reset preserve dedup persistence and reject credential settings', async (t) => {
  const f = await fixture(t);
  assert.equal((await f.api('/api/settings', { patch: { quantity: 25 }, resetGoal: false })).status, 200);
  assert.equal(f.engine.snapshot().goal.count, 3);
  assert.equal((await f.api('/api/settings', { patch: { apiKey: 'never-state' } })).status, 400);
  assert.equal((await f.api('/api/reset', {})).status, 200);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(f.engine.snapshot().goal.count, 0);
  assert.ok(f.persisted.length >= 2);
  assert.deepEqual(f.persisted.at(-1).dedup, ['persisted-event-id']);
});

test('connection secrets stay local and hosted capture ignores client destinations and credentials', async (t) => {
  const f = await fixture(t);
  assert.equal((await f.api('/api/connect', { username: 'newcreator', apiKey: 'replacement-private-live-key' })).status, 200);
  assert.deepEqual(f.calls[0], ['connect', { username: 'newcreator', apiKey: 'replacement-private-live-key' }]);
  assert.equal(f.secrets().tunnelToken, 'private-tunnel-secret');
  const result = await f.api('/api/capture/start', { mode: 'hosted', hostname: 'tree.example.com', origin: 'https://attacker.example.com', token: 'untrusted-token' });
  assert.equal(result.status, 200);
  const call = f.calls.find(([name]) => name === 'tunnel')[1];
  assert.equal(call, undefined);
  const state = await result.json();
  assert.equal(state.capture.url, 'https://tree.example.com/overlay');
  assert.equal(JSON.stringify(state).includes('private-'), false);
});

test('connect persists the normalized creator username without resetting the gift goal', async (t) => {
  const f = await fixture(t);
  const realEngine = new GoalEngine({ initialState: { goal: { count: 3 } } });
  f.engine.snapshot = () => realEngine.snapshot();
  f.engine.exportState = () => realEngine.exportState();
  f.engine.setSettings = (...args) => realEngine.setSettings(...args);
  realEngine.on('change', () => f.engine.emit('change'));
  const response = await f.api('/api/connect', { username: '  @newcreator  ' });
  assert.equal(response.status, 200);
  const state = await response.json();
  assert.equal(state.settings.username, 'newcreator');
  assert.equal(state.goal.count, 3);
  assert.equal(state.goal.cycle, 1);
  assert.equal(f.calls[0][1].username, 'newcreator');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(f.persisted.at(-1).settings.username, 'newcreator');
  assert.equal(f.persisted.at(-1).goal.count, 3);
});

test('static serving rejects traversal and symlinks outside the asset directory', async (t) => {
  const f = await fixture(t);
  await symlink(path.join(f.directory, 'private.txt'), path.join(f.publicDir, 'assets', 'escape.png'));
  assert.equal((await fetch(`${f.overlayOrigin}/assets/escape.png`)).status, 404);
  for (const pathname of ['/assets/%2e%2e%2f%2e%2e%2fprivate.txt', '/assets/%5c..%5cprivate.txt', '/assets/%00.png']) {
    const response = await fetch(`${f.overlayOrigin}${pathname}`);
    assert.equal(response.status, 400, pathname);
    assert.equal((await response.text()).includes('NEVER PUBLIC'), false);
  }
});

test('capture port conflicts fail explicitly rather than silently moving the named tunnel', async (t) => {
  const f = await fixture(t);
  await assert.rejects(createStudioServer({ engine: f.engine, live: f.live, tunnel: f.tunnel,
    publicDir: f.publicDir, adminPort: 0, overlayPort: f.server.ports.overlay }), /capture port .*already in use/);
});
