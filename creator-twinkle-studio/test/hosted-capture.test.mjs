import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createCaptureRelay, DEFAULT_CAPTURE_SNAPSHOT } from '../capture/relay.mjs';
import { HostedCaptureController } from '../src/hosted-capture.mjs';

const KEY = 'test-only-private-capture-key-0000000000000000';
const HTML = '<!doctype html><meta name="twinkle-overlay" content="creator-v1">';
const initial = () => structuredClone(DEFAULT_CAPTURE_SNAPSHOT);
const proof = (sequence = 1) => ({ sessionId: 'test-session-000000000000', sequence, nonce: `test-nonce-0000000000-${sequence}` });

async function relayFixture(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'twinkle-relay-test-'));
  await mkdir(path.join(directory, 'assets'));
  await Promise.all([
    writeFile(path.join(directory, 'overlay.html'), HTML),
    writeFile(path.join(directory, 'overlay.js'), '// overlay'),
    writeFile(path.join(directory, 'tree-renderer.js'), '// renderer'),
    writeFile(path.join(directory, 'assets', 'tree.png'), 'png'),
    writeFile(path.join(directory, 'assets', 'lights.json'), '{}'),
    writeFile(path.join(directory, 'studio.js'), 'PRIVATE CONTROL SOURCE'),
  ]);
  const relay = await createCaptureRelay({ writeKey: KEY, publicDir: directory });
  t.after(async () => { await relay.close(); await rm(directory, { recursive: true, force: true }); });
  const sync = (snapshot = initial(), syncProof = proof(), key = KEY) => fetch(`${relay.url}/api/sync`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ ...snapshot, sync: syncProof }),
  });
  return { relay, sync };
}

test('hosted relay exposes only capture assets and blocks controls and unauthenticated writes', async (t) => {
  const f = await relayFixture(t);
  for (const route of ['/overlay', '/overlay.js', '/tree-renderer.js', '/assets/tree.png', '/assets/lights.json', '/api/overlay', '/health']) {
    assert.equal((await fetch(`${f.relay.url}${route}`)).status, 200, route);
  }
  for (const route of ['/', '/studio.js', '/studio.css', '/index.html', '/api/state', '/assets/../studio.js', '/assets/%2e%2e%2fstudio.js']) {
    assert.equal((await fetch(`${f.relay.url}${route}`)).status, 404, route);
  }
  assert.equal((await f.sync(initial(), proof(), 'wrong-key')).status, 401);
  assert.equal((await fetch(`${f.relay.url}/api/reset`, { method: 'POST', body: '{}' })).status, 405);
  assert.equal((await fetch(`${f.relay.url}/api/sync`)).status, 405);
  assert.equal(f.relay.getSnapshot().goal.count, 0);
});

test('sync validates state, filters private fields, recomputes progress, and proves the public page received it', async (t) => {
  const f = await relayFixture(t);
  const snapshot = initial();
  snapshot.settings.username = 'never-public';
  snapshot.settings.apiKey = KEY;
  snapshot.goal.count = 42;
  snapshot.goal.progress = 999;
  const response = await f.sync(snapshot);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).receipt, proof());
  const publicPage = await fetch(`${f.relay.url}/overlay`);
  assert.equal(publicPage.headers.get('x-twinkle-sync'), proof().nonce);
  const publicState = await fetch(`${f.relay.url}/api/overlay`).then((r) => r.json());
  assert.equal(publicState.goal.progress, 0.42);
  assert.equal(publicState.goal.remaining, 58);
  assert.equal(Object.hasOwn(publicState.settings, 'username'), false);
  assert.equal(JSON.stringify(publicState).includes(KEY), false);
  assert.equal((await f.sync(snapshot)).status, 409);
  snapshot.goal.count = -1;
  assert.equal((await f.sync(snapshot, proof(2))).status, 400);
  assert.equal(f.relay.getSnapshot().goal.count, 42);
  const oversized = await fetch(`${f.relay.url}/api/sync`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` }, body: JSON.stringify({ padding: 'x'.repeat(40000) }) });
  assert.equal(oversized.status, 413);
});

test('hosted controller verifies a real relay, syncs latest local goal, and sends credentials only to sync', async (t) => {
  const f = await relayFixture(t);
  let snapshot = initial();
  const requests = [];
  const controller = new HostedCaptureController({ baseUrl: 'https://tree.example.com', writeKey: KEY,
    getSnapshot: () => snapshot, debounceMs: 5, heartbeatMs: 10000,
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      const response = await fetch(`${f.relay.url}${new URL(url).pathname}`, options);
      return new Response(await response.text(), { status: response.status, headers: response.headers });
    } });
  t.after(() => controller.stop());
  assert.equal(controller.state.url, null);
  const ready = await controller.start();
  assert.equal(ready.status, 'ready');
  assert.equal(ready.url, 'https://tree.example.com/overlay');
  assert.equal(ready.temporary, false);
  assert.equal(requests[0].options.headers.Authorization, `Bearer ${KEY}`);
  assert.equal(requests[1].options.headers.Authorization, undefined);
  snapshot = initial(); snapshot.goal.count = 17;
  const synced = new Promise((resolve) => controller.on('status', (state) => { if (state.status === 'ready' && f.relay.getSnapshot().goal.count === 17) resolve(); }));
  controller.update(snapshot);
  await synced;
  assert.equal(f.relay.getSnapshot().goal.count, 17);
  assert.equal(JSON.stringify(controller.state).includes(KEY), false);
});

test('controller rejects sign-in redirects and mismatched relay proofs without exposing a source URL', async (t) => {
  for (const mode of ['redirect', 'wrong-receipt', 'wrong-page']) {
    const controller = new HostedCaptureController({ baseUrl: 'https://tree.example.com', writeKey: KEY,
      getSnapshot: initial, retryBaseMs: 10000,
      fetchImpl: async (url, options) => {
        if (mode === 'redirect') return new Response('', { status: 302, headers: { Location: '/login' } });
        if (url.endsWith('/api/sync')) {
          const sync = JSON.parse(options.body).sync;
          return Response.json({ ok: true, receipt: mode === 'wrong-receipt' ? { ...sync, nonce: 'other-nonce' } : sync },
            { headers: { 'X-Twinkle-Sync': sync.nonce } });
        }
        return new Response(HTML, { headers: { 'Content-Type': 'text/html', 'X-Twinkle-Sync': 'another-desktop' } });
      } });
    t.after(() => controller.stop());
    const state = await controller.start();
    assert.equal(state.status, 'error', mode);
    assert.equal(state.url, null, mode);
  }
});

test('controller keeps a single sync in flight and flushes the newest queued state', async (t) => {
  const f = await relayFixture(t);
  let release;
  let seen = 0;
  let active = 0;
  let maximum = 0;
  const firstGate = new Promise((resolve) => { release = resolve; });
  const controller = new HostedCaptureController({ baseUrl: 'https://tree.example.com', writeKey: KEY,
    getSnapshot: initial, debounceMs: 2,
    fetchImpl: async (url, options) => {
      ++active; maximum = Math.max(maximum, active);
      if (url.endsWith('/api/sync') && ++seen === 1) await firstGate;
      const response = await fetch(`${f.relay.url}${new URL(url).pathname}`, options);
      const result = new Response(await response.text(), { status: response.status, headers: response.headers });
      --active;
      return result;
    } });
  t.after(() => controller.stop());
  const starting = controller.start();
  for (const count of [1, 3, 9]) { const snapshot = initial(); snapshot.goal.count = count; controller.update(snapshot); }
  const latest = new Promise((resolve) => controller.on('status', (state) => { if (state.status === 'ready' && f.relay.getSnapshot().goal.count === 9) resolve(); }));
  release();
  await starting;
  await latest;
  assert.equal(maximum, 1);
  assert.equal(f.relay.getSnapshot().goal.count, 9);
});

test('controller rejects non-HTTPS or non-.com destinations and short credentials', () => {
  for (const baseUrl of ['http://tree.example.com', 'https://tree.example.net', 'https://tree.example.com/login']) {
    assert.throws(() => new HostedCaptureController({ baseUrl, writeKey: KEY, getSnapshot: initial }), TypeError);
  }
  assert.throws(() => new HostedCaptureController({ baseUrl: 'https://tree.example.com', writeKey: 'short', getSnapshot: initial }), TypeError);
});

test('incoming gift updates do not bypass the reconnect backoff', async (t) => {
  let calls = 0;
  const controller = new HostedCaptureController({ baseUrl: 'https://tree.example.com', writeKey: KEY,
    getSnapshot: initial, debounceMs: 1, retryBaseMs: 100, retryMaxMs: 100,
    fetchImpl: async () => { ++calls; throw new Error('offline'); } });
  t.after(() => controller.stop());
  await controller.start();
  for (let count = 1; count < 10; ++count) { const state = initial(); state.goal.count = count; controller.update(state); }
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(calls, 1);
  assert.equal(controller.state.url, null);
});
