// Read-only TikTok LIVE chat and Secret Tree gifts. No viewer credentials.
export function createLive(onEligible, onChange, onTree = () => {}) {
  const initial = () => ({
    channel: '', connected: false, message: 'Waiting for LIVE',
    received: 0, eligible: 0, unknown: 0
  });
  let state = initial(), client, generation = 0, watchdog, refresh;
  const seen = new Set();
  const seenGifts = new Set();
  const status = () => ({ ...state });
  function change(message, connected = false) {
    clearTimeout(refresh);
    refresh = undefined;
    Object.assign(state, { message, connected });
    onChange();
    return status();
  }
  function disconnect(c) {
    if (c) Promise.resolve().then(() => c.disconnect()).catch(() => {});
  }
  function cancel() {
    generation++;
    clearTimeout(watchdog);
    disconnect(client);
    client = null;
  }
  function stop() {
    cancel();
    state = initial();
    return change(state.message);
  }
  const clean = (s, length) => typeof s === 'string'
    ? [...s.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/gu, ' ').trim()].slice(0, length).join('')
    : '';
  function receive(e) {
    const common = e?.common ?? e?.event;
    const key = String(common?.msgId || e?.msgId || '');
    if (!key || key === '0' || seen.has(key)) return;
    seen.add(key);
    if (seen.size > 10000) seen.delete(seen.values().next().value);
    const now = Date.now(), stamp = Number(common?.createTime || e?.createTime);
    const at = stamp < 1e11 ? stamp * 1000 : stamp;
    if (!Number.isSafeInteger(at) || at < now - 15000 || at > now + 2000) return;
    state.received++;
    refresh ??= setTimeout(() => { refresh = undefined; onChange(); }, 500);
    const u = e.user;
    const role = u?.followInfo?.followStatus;
    if (![1, 2, '1', '2'].includes(role)) {
      if (role !== 0 && role !== '0') state.unknown++;
      return;
    }
    const id = String(u.id || u.userId || '');
    const handle = clean(u.displayId || u.uniqueId, 64);
    const name = clean(u.nickname, 64);
    const text = e.comment || e.content;
    if (!name || !id || id === '0' || typeof text !== 'string' || text.length > 500 ||
        handle.toLowerCase() === state.channel || e.visibleToSender === true) return;
    const comment = clean(text, 500);
    if (!comment) return;
    state.eligible++;
    onEligible({name, handle, id, comment, at: Math.min(at, now)});
  }
  const ref = value => value && value !== '0' ? String(value) : '';
  function gift(e) {
    const details = e?.gift || e?.giftDetails || e?.extendedGiftInfo;
    const giftId = ref(e?.giftId) || ref(details?.id);
    const label = details?.name || details?.giftName || e?.giftName;
    if (giftId !== '13022' && !/^secret\s+tree$/i.test(clean(label, 64))) return;
    const recipient = clean(e.toUser?.displayId || e.toUser?.uniqueId, 64);
    if (recipient && recipient.toLowerCase().replace(/^@/, '') !== state.channel) return;
    const id = ref(e.user?.id) || ref(e.user?.userId);
    const handle = clean(e.user?.displayId || e.user?.uniqueId, 64);
    const name = clean(e.user?.nickname, 64) || handle;
    if (!id || !name) return;
    const common = e.common ?? e.event;
    const now = Date.now(), stamp = Number(common?.createTime || e.createTime || now);
    const at = stamp < 1e11 ? stamp * 1000 : stamp;
    if (!Number.isSafeInteger(at) || (at && (at < now - 120000 || at > now + 10000))) return;
    const type = details?.type ?? details?.giftType ?? e.giftType;
    const group = ref(e.groupId);
    // Type 1 events are cumulative. Only the final event has the complete count.
    const streak = Number(type) === 1 || (type == null && group);
    if (streak && Number(e.repeatEnd) !== 1) return;
    const count = Number(e.repeatCount ?? 1) === 0 ? 1 : Number(e.repeatCount ?? 1);
    if (!Number.isSafeInteger(count) || count < 1) return;
    // A final event may be delivered twice with different message IDs.
    const message = ref(common?.msgId) || ref(e.msgId);
    const keys = [
      ['group', streak && group], ['order', ref(e.orderId)],
      ['msg', message], ['log', !message && !ref(e.orderId) && ref(e.logId)]
    ].filter(([, value]) => value).map(([kind, value]) => id + '/' + kind + '/' + value);
    if (!keys.length || keys.some(k => seenGifts.has(k))) return;
    for (const k of keys) {
      seenGifts.add(k);
      if (seenGifts.size > 10000) seenGifts.delete(seenGifts.values().next().value);
    }
    onTree({name, handle, id, count, eventId: keys[0], at: Math.min(at || now, now)});
  }
  async function connect(token) {
    const active = () => generation === token;
    function fail(message) {
      if (!active()) return;
      cancel();
      change(message);
    }
    watchdog = setTimeout(() => fail('Connection timed out.'), 35000);
    try {
      const { TikTokLiveConnection } = await import('tiktok-live-connector');
      if (!active()) return;
      const c = client = new TikTokLiveConnection(state.channel, {
        processInitialData: false, enableExtendedGiftInfo: false
      });
      c.on('chat', e => { if (active() && state.connected) receive(e); });
      c.on('gift', e => { if (active() && state.connected) gift(e); });
      c.on('error', () => {}); // connect rejects on startup, disconnected signals socket closure.
      c.on('streamEnd', () => fail('LIVE ended.'));
      c.on('disconnected', () => fail('Chat disconnected.'));
      await c.connect();
      if (!active()) return disconnect(c);
      clearTimeout(watchdog);
      change('Listening to @' + state.channel, true);
    } catch (err) {
      const message = String(err?.message || '');
      if (/offline|not live|isn.t online|not currently live/i.test(message)) fail('Try again once you are LIVE.');
      else if (/429|rate limit/i.test(message)) fail('Connection limit reached. Try again later.');
      else fail('Chat unavailable. Check the username and try again.');
    }
  }
  function start(username) {
    const channel = typeof username === 'string' ? username.trim().replace(/^@/, '').toLowerCase() : '';
    if (!/^[a-z0-9_][a-z0-9_.]{0,23}$/.test(channel) || channel.endsWith('.') || channel.includes('..'))
      throw Error('Enter your TikTok @username.');
    cancel();
    state = { ...initial(), channel };
    connect(generation);
    return change('Connecting to @' + channel + '…');
  }
  return { start, stop, status };
}
