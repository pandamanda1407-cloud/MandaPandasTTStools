import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { LiveController } from '../src/live-controller.mjs';

const turn = () => new Promise((resolve) => setImmediate(resolve));
const sampleGifts = [
  { id: 999, name: 'Red gift', diamond_count: 10, image: { url_list: ['https://example.com/red.png'] } },
  { id: '5655', name: 'Rose', diamond_count: 1, image: { url_list: ['https://example.com/rose.png'] } },
  { id: '998', name: 'Apple', diamond_count: 10 },
];

class FakeConnection extends EventEmitter {
  constructor({ connectError, giftsError, roomError, gifts = sampleGifts, connectWait, giftsWait } = {}) {
    super();
    this.options = { connectError, giftsError, roomError, gifts, connectWait, giftsWait };
    this.roomInfo = { owner: { id_str: '300' } };
    this.webClient = { roomId: '' };
    this.calls = { connect: 0, disconnect: 0, gifts: 0, room: 0 };
  }
  get roomId() { return this.webClient.roomId; }
  async connect() {
    this.calls.connect += 1;
    if (this.options.connectWait) await this.options.connectWait;
    if (this.options.connectError) throw this.options.connectError;
    this.webClient.roomId = '400';
    return { roomId: '400', roomInfo: this.roomInfo };
  }
  async disconnect() {
    this.calls.disconnect += 1;
    this.emit('disconnected');
  }
  async fetchRoomId() {
    this.calls.room += 1;
    if (this.options.roomError) throw this.options.roomError;
    this.webClient.roomId = '400';
    return '400';
  }
  async fetchAvailableGifts() {
    this.calls.gifts += 1;
    if (this.options.giftsWait) await this.options.giftsWait;
    if (this.options.giftsError) throw this.options.giftsError;
    return this.options.gifts;
  }
}

function setup(connectionOptions = {}, initialCatalog = {}) {
  const connections = [];
  const factoryCalls = [];
  const settings = { username: 'creator' };
  const controller = new LiveController({
    getSettings: () => settings,
    initialCatalog,
    connectorFactory: async (username, options) => {
      factoryCalls.push({ username, options });
      const connection = new FakeConnection(typeof connectionOptions === 'function' ? connectionOptions(connections.length) : connectionOptions);
      connections.push(connection);
      return connection;
    },
  });
  return { controller, connections, factoryCalls, settings };
}

test('connecting receives gifts with room and host context and never enables historical data', async () => {
  const { controller, connections, factoryCalls } = setup();
  const gifts = [];
  controller.on('gift', (gift) => gifts.push(gift));
  await controller.connect({ username: '@creator', apiKey: 'creator-owned-test-key' });
  await turn();
  assert.equal(controller.status.status, 'connected');
  assert.equal(factoryCalls[0].options.processInitialData, false);
  assert.equal(factoryCalls[0].options.enableExtendedGiftInfo, false);
  assert.equal(factoryCalls[0].options.signApiKey, 'creator-owned-test-key');
  connections[0].emit('gift', { giftId: 5655, repeatCount: 1 });
  assert.deepEqual(gifts, [{ data: { giftId: 5655, repeatCount: 1 }, roomId: '400', hostId: '300' }]);
  assert.equal(JSON.stringify(controller.status).includes('creator-owned-test-key'), false);
  await controller.stop();
  connections[0].emit('gift', { giftId: 5655, repeatCount: 1 });
  assert.equal(gifts.length, 1);
});

test('catalog normalization sorts costs and names, deduplicates IDs, and uses secure artwork only', async () => {
  const { controller } = setup({ gifts: [...sampleGifts,
    { id: '999', name: 'Red gift updated', diamond_count: 10, image: 'http://example.com/unsafe.png' },
    { id: 'invalid', name: 'Invalid', diamond_count: 1 },
  ] });
  const catalog = await controller.refreshGifts();
  assert.deepEqual(catalog.gifts.map((gift) => gift.id), ['5655', '998', '999']);
  assert.equal(catalog.gifts[2].name, 'Red gift updated');
  assert.equal(catalog.gifts[2].image, '');
  assert.equal(catalog.source, 'live');
  assert.equal(catalog.refreshing, false);
  assert.ok(catalog.updatedAt > 0);
  await controller.stop();
});

test('studio startup refreshes an overdue catalog without opening a LIVE socket', async () => {
  const { controller, connections } = setup({}, { gifts: sampleGifts, updatedAt: Date.now() - 25 * 60 * 60 * 1000 });
  controller.start();
  await turn();
  assert.equal(connections.length, 1);
  assert.equal(connections[0].calls.room, 1);
  assert.equal(connections[0].calls.gifts, 1);
  assert.equal(connections[0].calls.connect, 0);
  assert.equal(controller.status.status, 'disconnected');
  await controller.stop();
});

test('fresh saved catalogs do not refresh on open; manual refresh always requests the list', async () => {
  const { controller, connections } = setup({}, { gifts: sampleGifts, updatedAt: Date.now() });
  controller.start();
  await turn();
  assert.equal(connections.length, 0);
  await controller.refreshGifts({ force: true });
  assert.equal(connections.length, 1);
  assert.equal(connections[0].calls.gifts, 1);
  await controller.stop();
});

test('a failed gift-list request preserves the saved list and does not disconnect LIVE', async () => {
  const { controller } = setup({ giftsError: new Error('network request failed') }, { gifts: sampleGifts, updatedAt: 1_000 });
  await controller.connect({ username: 'creator' });
  await turn();
  assert.equal(controller.status.status, 'connected');
  assert.equal(controller.catalog.source, 'cached');
  assert.equal(controller.catalog.gifts.length, 3);
  assert.match(controller.catalog.error, /saved list/);
  assert.equal(controller.catalog.updatedAt, 1_000);
  await controller.stop();
});

test('offline refresh reports the limitation without fabricating an all-gifts catalog', async () => {
  const error = Object.assign(new Error('Creator is offline'), { name: 'UserOfflineError' });
  const { controller } = setup({ roomError: error });
  const catalog = await controller.refreshGifts();
  assert.equal(catalog.source, 'starter');
  assert.equal(catalog.gifts.length, 1);
  assert.equal(catalog.gifts[0].name, 'Rose');
  assert.match(catalog.error, /offline/);
  assert.equal(catalog.updatedAt, 0);
  await controller.stop();
});

test('creator-owned key/auth failures stop automatic retries and redact upstream messages', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const authError = Object.assign(new Error('Invalid API key: do-not-display-this-secret'), { statusCode: 401 });
  const { controller, connections } = setup({ connectError: authError });
  await controller.connect({ username: 'creator' });
  assert.equal(controller.status.status, 'error');
  assert.match(controller.status.message, /creator’s own Euler Stream API key/);
  assert.equal(controller.status.message.includes('do-not-display-this-secret'), false);
  t.mock.timers.tick(600_000);
  await turn();
  assert.equal(connections.length, 1);
  await controller.stop();
});

test('network failures schedule one retry and disconnect cancels pending retries', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { controller, connections } = setup((index) => index === 0 ? { connectError: new Error('socket failed') } : {});
  await controller.connect({ username: 'creator' });
  assert.equal(controller.status.status, 'waiting');
  connections[0].emit('disconnected');
  connections[0].emit('disconnected');
  t.mock.timers.tick(5_000);
  await turn();
  assert.equal(connections.length, 2);
  assert.equal(controller.status.status, 'connected');
  connections[1].emit('disconnected');
  await controller.disconnect();
  t.mock.timers.tick(600_000);
  await turn();
  assert.equal(connections.length, 2);
  assert.equal(controller.status.status, 'disconnected');
  await controller.stop();
});

test('a connection completing after cancellation cannot become active or emit gifts', async () => {
  let release;
  const wait = new Promise((resolve) => { release = resolve; });
  const { controller, connections } = setup({ connectWait: wait });
  let gifts = 0;
  controller.on('gift', () => { gifts += 1; });
  const pending = controller.connect({ username: 'creator' });
  await turn();
  await controller.disconnect();
  release();
  await pending;
  connections[0].emit('gift', { giftId: 5655 });
  assert.equal(controller.status.status, 'disconnected');
  assert.equal(gifts, 0);
  await controller.stop();
});

test('overlapping refresh requests share one fetch and getters return independent copies', async () => {
  const { controller, connections } = setup();
  await Promise.all([controller.refreshGifts(), controller.refreshGifts(), controller.refreshGifts()]);
  assert.equal(connections.length, 1);
  assert.equal(connections[0].calls.gifts, 1);
  const catalog = controller.catalog;
  catalog.gifts[0].name = 'corrupted';
  assert.notEqual(controller.catalog.gifts[0].name, 'corrupted');
  await controller.stop();
});

test('daily metadata refresh runs while open and leaves the LIVE socket closed', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1_800_000_000_000 });
  const { controller, connections } = setup({}, { gifts: sampleGifts, updatedAt: Date.now() });
  controller.start();
  await turn();
  assert.equal(connections.length, 0);
  t.mock.timers.tick(24 * 60 * 60 * 1000);
  await turn();
  assert.equal(connections.length, 1);
  assert.equal(connections[0].calls.connect, 0);
  assert.equal(connections[0].calls.gifts, 1);
  await controller.stop();
});

test('catalog refresh on reopen uses the saved creator key without connecting LIVE', async () => {
  const calls = [];
  const controller = new LiveController({
    getSettings: () => ({ username: 'creator' }),
    getApiKey: async () => 'saved-creator-key',
    connectorFactory: async (username, options) => {
      calls.push({ username, options });
      return new FakeConnection();
    },
  });
  controller.start();
  await turn();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.signApiKey, 'saved-creator-key');
  assert.equal(controller.status.status, 'disconnected');
  assert.equal(JSON.stringify(controller.catalog).includes('saved-creator-key'), false);
  await controller.stop();
});

test('a persisted last room supports an offline refresh without opening a socket', async () => {
  const offline = Object.assign(new Error('Creator is offline'), { name: 'UserOfflineError' });
  const { controller, connections } = setup({ roomError: offline }, {
    gifts: sampleGifts, updatedAt: 1_000, username: 'creator', lastRoomId: '777',
  });
  await controller.refreshGifts();
  assert.equal(connections[0].calls.connect, 0);
  assert.equal(connections[0].webClient.roomId, '777');
  assert.equal(connections[0].calls.gifts, 1);
  assert.equal(controller.catalog.lastRoomId, '777');
  assert.equal(controller.catalog.username, 'creator');
  assert.equal(controller.catalog.error, null);
  await controller.stop();
});

test('metadata resolving after disconnect can update cache but cannot reconnect LIVE', async () => {
  let release;
  const wait = new Promise((resolve) => { release = resolve; });
  const { controller, connections } = setup({ giftsWait: wait });
  await controller.connect({ username: 'creator' });
  await turn();
  await controller.disconnect();
  release();
  await turn();
  assert.equal(controller.catalog.source, 'live');
  assert.equal(controller.catalog.gifts.length, 3);
  assert.equal(controller.status.status, 'disconnected');
  assert.equal(connections.length, 1);
  assert.equal(connections[0].calls.connect, 1);
  await controller.stop();
});

test('a late response from the previous creator never replaces the new active creator catalog', async () => {
  let release;
  const wait = new Promise((resolve) => { release = resolve; });
  const { controller, settings, factoryCalls } = setup((index) => index === 0
    ? { giftsWait: wait, gifts: [{ id: '999', name: 'Old creator gift', diamond_count: 1 }] }
    : { gifts: [{ id: '998', name: 'New creator gift', diamond_count: 1 }] });
  await controller.connect({ username: 'creator' });
  await turn();
  settings.username = 'newcreator';
  const published = [];
  controller.on('catalog', (catalog) => published.push(catalog));
  await controller.connect({ username: 'newcreator' });
  release();
  await turn();
  await turn();
  assert.equal(factoryCalls[1].username, 'newcreator');
  assert.equal(controller.catalog.username, 'newcreator');
  assert.equal(controller.catalog.gifts[0].name, 'New creator gift');
  assert.equal(published.some((catalog) => catalog.gifts.some((gift) => gift.name === 'Old creator gift')), false);
  await controller.stop();
});
