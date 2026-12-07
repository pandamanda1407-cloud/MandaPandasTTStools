import test from 'node:test';
import assert from 'node:assert/strict';
import { GoalEngine, MAX_GOAL_QUANTITY } from '../src/goal-engine.mjs';

function streak(count, { group = '100', sender = '200', msg = `m-${group}-${count}`, end = false, gift = '5655', recipient = '300' } = {}) {
  return { giftId: gift, gift: { type: 1 }, repeatCount: count, repeatEnd: end ? 1 : 0, groupId: group, user: { id: sender }, toUser: { id: recipient }, common: { msgId: msg } };
}
const context = { roomId: '400', hostId: '300' };
const ordinary = (count, msg, gift = 5655) => ({ giftId: gift, gift: { type: 0 }, repeatCount: count, common: { msgId: msg }, user: { id: '200' } });

test('cumulative streaks, final updates, repeated messages, and parallel senders count once', () => {
  const engine = new GoalEngine();
  engine.ingestGift(streak(1), context);
  engine.ingestGift(streak(2), context);
  engine.ingestGift(streak(3), context);
  engine.ingestGift(streak(3, { end: true, msg: 'final-1' }), context);
  engine.ingestGift(streak(3, { end: true, msg: 'final-2' }), context);
  engine.ingestGift(streak(2, { sender: '201', msg: 'other-user' }), context);
  engine.ingestGift(streak(1, { group: '101' }), context);
  assert.equal(engine.snapshot().goal.count, 6);
  assert.equal(engine.snapshot().goal.progress, 0.06);
});

test('selected gift and recipient are enforced, IDs normalize across numbers and strings', () => {
  const engine = new GoalEngine();
  assert.equal(engine.ingestGift(streak(5, { gift: '999' }), context).reason, 'different-gift');
  assert.equal(engine.ingestGift(streak(5, { recipient: '301' }), context).reason, 'different-recipient');
  engine.ingestGift({ ...ordinary(2, 'numeric'), giftId: 5655n, toUser: { id: 300n } }, { roomId: 400, hostId: 300 });
  assert.equal(engine.snapshot().goal.count, 2);
});

test('non-streak gifts deduplicate by room and message, not by gift or sender', () => {
  const engine = new GoalEngine();
  engine.ingestGift(ordinary(2, 'same'), context);
  engine.ingestGift(ordinary(2, 'same'), context);
  engine.ingestGift(ordinary(1, 'another'), context);
  engine.ingestGift(ordinary(2, 'same'), { roomId: '401', hostId: '300' });
  assert.equal(engine.snapshot().goal.count, 5);
});

test('manual completion remains fully lit and capped until Reset', () => {
  let now = 1_000;
  const engine = new GoalEngine({ now: () => now });
  engine.setSettings({ quantity: 5 }, { resetGoal: true });
  engine.ingestGift(ordinary(8, 'first'), context);
  engine.ingestGift(ordinary(2, 'second'), context);
  now += 60_000;
  assert.equal(engine.tick(), false);
  assert.deepEqual(engine.snapshot().goal, { count: 5, target: 5, remaining: 0, progress: 1, complete: true, cycle: 2, resetAt: null, queued: 0 });
  engine.reset();
  assert.equal(engine.snapshot().goal.count, 0);
  assert.equal(engine.snapshot().goal.complete, false);
});

test('auto completion holds ten seconds and preserves excess and gifts during the hold', () => {
  let now = 1_000;
  const engine = new GoalEngine({ now: () => now, holdMs: 10_000 });
  engine.setSettings({ quantity: 5, autoReset: true }, { resetGoal: true });
  engine.ingestGift(ordinary(8, 'a'), context);
  engine.ingestGift(ordinary(4, 'b'), context);
  assert.equal(engine.snapshot().goal.count, 5);
  assert.equal(engine.snapshot().goal.queued, 7);
  assert.equal(engine.snapshot().goal.resetAt, 11_000);
  now = 10_999;
  assert.equal(engine.tick(), false);
  now = 11_000;
  assert.equal(engine.tick(), true);
  assert.equal(engine.snapshot().goal.count, 5);
  assert.equal(engine.snapshot().goal.queued, 2);
  assert.equal(engine.snapshot().goal.resetAt, 21_000);
  now = 21_000;
  engine.tick();
  assert.equal(engine.snapshot().goal.count, 2);
  assert.equal(engine.snapshot().goal.queued, 0);
  assert.equal(engine.snapshot().goal.resetAt, null);
  assert.equal(engine.snapshot().goal.cycle, 4);
});

test('goal reset and app restart retain streak and message deduplication', () => {
  let now = 10_000;
  let engine = new GoalEngine({ now: () => now });
  engine.ingestGift(streak(4), context);
  engine.reset();
  engine.ingestGift(streak(4, { end: true, msg: 'end' }), context);
  assert.equal(engine.snapshot().goal.count, 0);
  engine.ingestGift(streak(6, { msg: 'later' }), context);
  assert.equal(engine.snapshot().goal.count, 2);
  engine = new GoalEngine({ now: () => now, initialState: JSON.parse(JSON.stringify(engine.exportState())) });
  engine.ingestGift(streak(6, { end: true, msg: 'replayed-end' }), context);
  engine.ingestGift(streak(7, { msg: 'next' }), context);
  assert.equal(engine.snapshot().goal.count, 3);
});

test('changing gift during an observed combo only credits new increments', () => {
  const engine = new GoalEngine();
  engine.ingestGift(streak(4, { gift: '999' }), context);
  engine.setSettings({ gift: { id: '999', name: 'Example gift', coins: 10, image: '' } }, { resetGoal: true });
  engine.ingestGift(streak(6, { gift: '999', msg: 'next' }), context);
  assert.equal(engine.snapshot().goal.count, 2);
});

test('target changes require explicit new goal; style changes never reset progress', () => {
  const engine = new GoalEngine();
  engine.ingestGift(ordinary(20, 'a'), context);
  assert.throws(() => engine.setSettings({ quantity: 200 }), /new goal/);
  assert.throws(() => engine.setSettings({ gift: { id: '999', name: 'Other' } }), /new goal/);
  engine.setSettings({ showText: false, font: 'classic', textColor: '#ff0011', textSize: 48 });
  assert.equal(engine.snapshot().goal.count, 20);
  assert.equal(engine.snapshot().settings.showText, false);
  engine.setSettings({ quantity: 200 }, { resetGoal: true });
  assert.equal(engine.snapshot().goal.count, 0);
  assert.equal(engine.snapshot().goal.target, 200);
});

test('turning auto on after manual completion begins a fresh hold; turning it off cancels rollover', () => {
  let now = 1_000;
  const engine = new GoalEngine({ now: () => now });
  engine.setSettings({ quantity: 1 }, { resetGoal: true });
  engine.ingestGift(ordinary(1, 'a'), context);
  engine.setSettings({ autoReset: true });
  assert.equal(engine.snapshot().goal.resetAt, 11_000);
  now = 2_000;
  engine.setSettings({ autoReset: false });
  now = 20_000;
  assert.equal(engine.tick(), false);
  assert.equal(engine.snapshot().goal.complete, true);
});

test('reject invalid configuration and implausible quantities without changing progress', () => {
  const engine = new GoalEngine();
  for (const quantity of [0, -1, 1.5, NaN, Infinity, '10', MAX_GOAL_QUANTITY + 1]) {
    assert.throws(() => engine.setSettings({ quantity }, { resetGoal: true }), /quantity/);
  }
  assert.throws(() => engine.setSettings({ autoReset: 'yes' }), /on or off/);
  assert.throws(() => engine.setSettings({ textColor: 'url(https://example.com)' }), /color/);
  assert.throws(() => engine.setSettings({ username: 'https://example.com/@someone' }), /TikTok/);
  assert.throws(() => engine.setSettings({ secretKey: 'not-a-setting' }), /Unknown/);
  for (const amount of [0, -1, 1.5, Infinity, 1_000_001]) assert.equal(engine.ingestGift(ordinary(amount, `bad-${amount}`), context).accepted, false);
  assert.equal(engine.snapshot().goal.count, 0);
});

test('legacy boolean endings and missing group fallback support sequential streaks', () => {
  const engine = new GoalEngine();
  const legacy = (repeatCount, repeatEnd, msgId) => ({ giftId: 5655, giftType: 1, repeatCount, repeatEnd, uniqueId: 'viewer', msgId });
  engine.ingestGift(legacy(1, false, 'a'), context);
  engine.ingestGift(legacy(2, false, 'b'), context);
  engine.ingestGift(legacy(2, true, 'c'), context);
  engine.ingestGift(legacy(2, true, 'c'), context);
  engine.ingestGift(legacy(1, false, 'd'), context);
  engine.ingestGift(legacy(1, true, 'e'), context);
  assert.equal(engine.snapshot().goal.count, 3);
});

test('returned snapshots and exports cannot mutate the engine', () => {
  const engine = new GoalEngine();
  const snapshot = engine.snapshot();
  snapshot.settings.gift.id = '999';
  snapshot.settings.quantity = 1;
  snapshot.goal.count = 100;
  assert.equal(engine.snapshot().settings.gift.id, '5655');
  assert.equal(engine.snapshot().goal.count, 0);
});

test('a final marker reusing a message ID closes an ungrouped streak without recounting', () => {
  const engine = new GoalEngine();
  engine.ingestGift(streak(2, { group: '', msg: 'same-id' }), context);
  engine.ingestGift(streak(2, { group: '', msg: 'same-id', end: true }), context);
  engine.ingestGift(streak(1, { group: '', msg: 'new-streak' }), context);
  assert.equal(engine.snapshot().goal.count, 3);
});

test('distinct terminal-only ungrouped gifts count independently while their replays dedupe', () => {
  const engine = new GoalEngine();
  engine.ingestGift(streak(1, { group: '', msg: 'terminal-a', end: true }), context);
  engine.ingestGift(streak(1, { group: '', msg: 'terminal-b', end: true }), context);
  engine.ingestGift(streak(1, { group: '', msg: 'terminal-b', end: true }), context);
  engine.ingestGift(streak(1, { group: '', msg: 'terminal-a', end: true }), context);
  assert.equal(engine.snapshot().goal.count, 2);
});

test('new ungrouped streak counts its full first observed value even above the previous total', () => {
  const engine = new GoalEngine();
  engine.ingestGift(streak(2, { group: '', msg: 'previous-ending', end: true }), context);
  engine.ingestGift(streak(5, { group: '', msg: 'new-first-observed' }), context);
  engine.ingestGift(streak(5, { group: '', msg: 'new-ending', end: true }), context);
  engine.ingestGift(streak(5, { group: '', msg: 'new-ending', end: true }), context);
  assert.equal(engine.snapshot().goal.count, 7);
});
