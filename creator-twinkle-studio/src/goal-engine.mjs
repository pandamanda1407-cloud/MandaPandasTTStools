import { EventEmitter } from 'node:events';

export const MAX_GOAL_QUANTITY = 1_000_000;
const MAX_EVENT_QUANTITY = 1_000_000;
const LEDGER_TTL_MS = 24 * 60 * 60 * 1000;
const LEDGER_LIMIT = 20_000;

export const DEFAULT_SETTINGS = Object.freeze({
  username: '',
  gift: Object.freeze({ id: '5655', name: 'Rose', coins: 1, image: '' }),
  quantity: 100,
  autoReset: false,
  showText: true,
  font: 'clean',
  textColor: '#fff7ec',
  textSize: 32,
});

const copy = (value) => structuredClone(value);
const safeCount = (value, fallback = 0) => {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : fallback;
};
const truthyEnd = (value) => value === true || value === 1 || value === '1' || value === 'true';
const addSafely = (left, right) => Math.min(Number.MAX_SAFE_INTEGER, left + right);

function identifier(value) {
  if (typeof value === 'bigint') return value > 0n ? value.toString() : '';
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? String(value) : '';
  if (typeof value !== 'string') return '';
  const text = value.trim();
  if (!text || text === '0' || text.length > 120 || /[\u0000-\u001f]/.test(text)) return '';
  return text;
}

function giftIdentifier(value) {
  const id = identifier(value);
  return /^\d{1,40}$/.test(id) ? id.replace(/^0+(?=\d)/, '') : '';
}

function normalizeUsername(value) {
  if (typeof value !== 'string') throw new TypeError('TikTok username must be text.');
  let username = value.trim();
  if (!username) return '';
  if (/^https?:\/\//i.test(username)) {
    let parsed;
    try { parsed = new URL(username); } catch { throw new TypeError('Enter a valid TikTok username.'); }
    if (!['tiktok.com', 'www.tiktok.com', 'm.tiktok.com'].includes(parsed.hostname.toLowerCase())) {
      throw new TypeError('Enter a TikTok username or TikTok profile URL.');
    }
    username = parsed.pathname.split('/').find((part) => part.startsWith('@')) || '';
  }
  username = username.replace(/^@/, '');
  if (!/^[a-zA-Z0-9_.]{1,24}$/.test(username)) throw new TypeError('Enter a valid TikTok username.');
  return username;
}

function normalizeGift(value, previous) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Choose a gift.');
  const candidate = { ...previous, ...value };
  const id = giftIdentifier(candidate.id);
  if (!id) throw new TypeError('The selected gift needs a valid TikTok gift ID.');
  if (typeof candidate.name !== 'string' || !candidate.name.trim() || candidate.name.trim().length > 120) {
    throw new TypeError('The selected gift needs a name of up to 120 characters.');
  }
  const coins = Number(candidate.coins);
  if (!Number.isSafeInteger(coins) || coins < 0 || coins > 10_000_000) throw new TypeError('Invalid gift coin value.');
  const image = typeof candidate.image === 'string' ? candidate.image.trim() : '';
  if (image.length > 4096 || (image && !/^https:\/\//i.test(image))) {
    throw new TypeError('Gift artwork must use a secure HTTPS URL.');
  }
  return { id, name: candidate.name.trim(), coins, image };
}

function validateSettings(previous, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new TypeError('Invalid settings.');
  const allowed = new Set(Object.keys(DEFAULT_SETTINGS));
  for (const key of Object.keys(patch)) {
    if (!allowed.has(key)) throw new TypeError(`Unknown setting: ${key}`);
  }
  const next = { ...previous, ...patch };
  next.username = normalizeUsername(next.username);
  next.gift = normalizeGift(patch.gift ?? previous.gift, previous.gift);
  if (!Number.isSafeInteger(next.quantity) || next.quantity < 1 || next.quantity > MAX_GOAL_QUANTITY) {
    throw new RangeError(`Gift quantity must be a whole number from 1 to ${MAX_GOAL_QUANTITY.toLocaleString('en-US')}.`);
  }
  for (const key of ['autoReset', 'showText']) {
    if (typeof next[key] !== 'boolean') throw new TypeError(`${key} must be on or off.`);
  }
  if (typeof next.font !== 'string' || !/^[a-z][a-z0-9-]{0,31}$/.test(next.font)) {
    throw new TypeError('Choose a valid text font.');
  }
  if (typeof next.textColor !== 'string' || !/^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(next.textColor)) {
    throw new TypeError('Choose a valid text color.');
  }
  if (!Number.isSafeInteger(next.textSize) || next.textSize < 12 || next.textSize > 120) {
    throw new RangeError('Text size must be a whole number from 12 to 120.');
  }
  return next;
}

function restoreLedger(entries, now) {
  const result = new Map();
  if (!Array.isArray(entries)) return result;
  for (const entry of entries.slice(-LEDGER_LIMIT)) {
    if (!entry || typeof entry.key !== 'string' || entry.key.length > 1024) continue;
    const count = safeCount(entry.count, -1);
    const at = safeCount(entry.at, -1);
    if (count < 0 || count > MAX_EVENT_QUANTITY || at < now - LEDGER_TTL_MS || at > now + 60_000) continue;
    result.set(entry.key, {
      count,
      at,
      closed: Boolean(entry.closed),
      messageId: identifier(entry.messageId),
    });
  }
  return result;
}

/** Owns the goal independently of the TikTok transport and rendering. */
export class GoalEngine extends EventEmitter {
  constructor({ initialState = {}, now = Date.now, holdMs = 10_000 } = {}) {
    super();
    if (typeof now !== 'function') throw new TypeError('now must be a function.');
    if (!Number.isSafeInteger(holdMs) || holdMs < 0 || holdMs > 300_000) throw new RangeError('Invalid completion hold.');
    this._now = now;
    this._holdMs = holdMs;
    this._settings = validateSettings(copy(DEFAULT_SETTINGS), initialState.settings ?? {});
    const storedGoal = initialState.goal ?? {};
    this._count = Math.min(safeCount(storedGoal.count), this._settings.quantity);
    this._cycle = Math.max(1, safeCount(storedGoal.cycle, 1));
    this._queued = safeCount(storedGoal.queued);
    this._resetAt = null;
    if (this._settings.autoReset && this._count >= this._settings.quantity) {
      const saved = safeCount(storedGoal.resetAt, -1);
      this._resetAt = saved >= 0 ? saved : this._now() + this._holdMs;
    }
    this._streaks = restoreLedger(initialState.ledger?.streaks, this._now());
    this._messages = restoreLedger(initialState.ledger?.messages, this._now());
    this._lastPruneAt = this._now();
  }

  snapshot() {
    const target = this._settings.quantity;
    return {
      settings: copy(this._settings),
      goal: {
        count: this._count,
        target,
        remaining: Math.max(0, target - this._count),
        progress: Math.min(1, this._count / target),
        complete: this._count >= target,
        cycle: this._cycle,
        resetAt: this._resetAt,
        queued: this._queued,
      },
    };
  }

  exportState() {
    this._prune();
    const serialize = (map) => [...map].map(([key, value]) => ({ key, ...value }));
    return {
      version: 1,
      ...this.snapshot(),
      ledger: { streaks: serialize(this._streaks), messages: serialize(this._messages) },
    };
  }

  setSettings(patch, { resetGoal = false } = {}) {
    const next = validateSettings(this._settings, patch);
    const changesGoal = next.gift.id !== this._settings.gift.id || next.quantity !== this._settings.quantity;
    if (changesGoal && !resetGoal) {
      throw new Error('Changing the selected gift or quantity requires starting a new goal.');
    }
    const changed = JSON.stringify(next) !== JSON.stringify(this._settings);
    this._settings = next;
    if (resetGoal) {
      this._resetProgress();
    } else if (this._count >= next.quantity) {
      this._resetAt = next.autoReset ? (this._resetAt ?? this._now() + this._holdMs) : null;
    }
    if (changed || resetGoal) this._changed();
    return this.snapshot();
  }

  reset() {
    this._resetProgress();
    this._changed();
    return this.snapshot();
  }

  _resetProgress() {
    this._count = 0;
    this._queued = 0;
    this._resetAt = null;
    this._cycle = addSafely(this._cycle, 1);
    // The transaction ledger deliberately survives a goal reset.
  }

  tick() {
    if (!this._settings.autoReset || this._resetAt === null || this._now() < this._resetAt) return false;
    this._cycle = addSafely(this._cycle, 1);
    this._count = Math.min(this._queued, this._settings.quantity);
    this._queued -= this._count;
    this._resetAt = this._count >= this._settings.quantity ? this._now() + this._holdMs : null;
    this._changed();
    return true;
  }

  ingestGift(raw, { roomId = '', hostId = '' } = {}) {
    this.tick();
    if (!raw || typeof raw !== 'object') return { accepted: false, amount: 0, reason: 'invalid-gift' };
    const giftId = giftIdentifier(raw.giftId ?? raw.gift_id ?? raw.gift?.id);
    const recipientId = identifier(raw.toUser?.id ?? raw.toUser?.userId ?? raw.toUserId ?? raw.recipientId);
    if (identifier(hostId) && recipientId && recipientId !== identifier(hostId)) {
      return { accepted: false, amount: 0, reason: 'different-recipient' };
    }
    const count = Number(raw.repeatCount ?? raw.repeat_count ?? 1);
    if (!giftId || !Number.isSafeInteger(count) || count < 1 || count > MAX_EVENT_QUANTITY) {
      return { accepted: false, amount: 0, reason: 'invalid-gift' };
    }
    const room = identifier(roomId) || identifier(raw.common?.roomId ?? raw.roomId) || 'unknown-room';
    const sender = identifier(raw.user?.id ?? raw.user?.userId ?? raw.userId ?? raw.user?.displayId ?? raw.uniqueId) || 'unknown-sender';
    const group = identifier(raw.groupId ?? raw.group_id);
    const messageId = identifier(raw.common?.msgId ?? raw.msgId ?? raw.messageId ?? raw.common?.messageId);
    const isStreak = Number(raw.gift?.type ?? raw.giftType ?? raw.extendedGiftInfo?.type) === 1 || Boolean(group);
    const ended = truthyEnd(raw.repeatEnd ?? raw.repeat_end);
    const at = this._now();
    this._prune();
    const messageKey = messageId ? JSON.stringify([room, messageId]) : '';
    const priorMessage = messageKey ? this._messages.get(messageKey) : null;
    if (priorMessage && count <= priorMessage.count) {
      // Some transports reuse a message ID for the final streak marker.
      if (isStreak && ended) {
        const key = JSON.stringify([room, sender, giftId, group || 'ungrouped']);
        const previous = this._streaks.get(key);
        if (previous && !previous.closed) {
          previous.closed = true;
          previous.at = at;
          this._changed();
        }
      }
      return { accepted: false, amount: 0, reason: 'duplicate' };
    }

    let amount = count;
    let ledgerChanged = false;
    if (isStreak) {
      // A group ID is the preferred identity. Without one, cumulative frames
      // belong to the open streak; a fresh message after its final marker starts
      // another streak. Stable message IDs still dedupe terminal-only gifts.
      // A replay that changes BOTH group identity and message identity cannot be
      // distinguished from a new transaction, so this fallback makes no such claim.
      const key = JSON.stringify([room, sender, giftId, group || 'ungrouped']);
      const previous = this._streaks.get(key);
      let previousCount = previous?.count ?? 0;
      const freshUngroupedStreak = !group && previous?.closed && messageId && !priorMessage;
      if (freshUngroupedStreak) {
        previousCount = 0;
      }
      amount = Math.max(0, count - previousCount);
      if (!group && previous?.closed && !freshUngroupedStreak && ended && count <= previousCount) amount = 0;
      const entry = {
        count: Math.max(previousCount, count),
        at,
        closed: ended || (amount === 0 && Boolean(previous?.closed)),
        messageId: messageId || previous?.messageId || '',
      };
      this._streaks.delete(key);
      this._streaks.set(key, entry);
      ledgerChanged = true;
    } else if (priorMessage) {
      amount = Math.max(0, count - priorMessage.count);
    }

    if (messageKey) {
      this._messages.delete(messageKey);
      this._messages.set(messageKey, { count, at, closed: ended, messageId });
      ledgerChanged = true;
    }
    this._trimLedger(this._streaks);
    this._trimLedger(this._messages);

    // Record unrelated gifts too, so selecting that gift midway through an
    // existing streak only counts subsequent increments.
    if (giftId !== this._settings.gift.id) {
      if (ledgerChanged) this._changed();
      return { accepted: false, amount: 0, reason: 'different-gift' };
    }
    if (amount <= 0) {
      if (ledgerChanged) this._changed();
      return { accepted: false, amount: 0, reason: 'duplicate' };
    }
    const target = this._settings.quantity;
    if (this._count >= target) {
      if (this._settings.autoReset) this._queued = addSafely(this._queued, amount);
      if (ledgerChanged || this._settings.autoReset) this._changed();
      return { accepted: true, amount, reason: this._settings.autoReset ? 'queued' : 'goal-complete' };
    }
    const applied = Math.min(amount, target - this._count);
    this._count += applied;
    if (this._settings.autoReset) this._queued = addSafely(this._queued, amount - applied);
    if (this._count >= target && this._settings.autoReset) this._resetAt = at + this._holdMs;
    this._changed();
    return { accepted: true, amount, reason: this._count >= target ? 'completed' : 'counted' };
  }

  _trimLedger(map) {
    while (map.size > LEDGER_LIMIT) map.delete(map.keys().next().value);
  }

  _prune() {
    const now = this._now();
    if (now - this._lastPruneAt < 60_000) return;
    for (const map of [this._streaks, this._messages]) {
      for (const [key, value] of map) if (now - value.at > LEDGER_TTL_MS) map.delete(key);
    }
    this._lastPruneAt = now;
  }

  _changed() { this.emit('change', this.snapshot()); }
}
