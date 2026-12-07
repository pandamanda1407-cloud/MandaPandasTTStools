import { EventEmitter } from 'node:events';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const STARTER_GIFTS = [{ id: '5655', name: 'Rose', coins: 1, image: '' }];
const clone = (value) => structuredClone(value);

function usernameFrom(value) {
  let username = typeof value === 'string' ? value.trim() : '';
  if (/^https?:\/\//i.test(username)) {
    let url;
    try { url = new URL(username); } catch { throw new TypeError('Enter a valid TikTok username.'); }
    if (!['tiktok.com', 'www.tiktok.com', 'm.tiktok.com'].includes(url.hostname.toLowerCase())) {
      throw new TypeError('Enter the creator’s TikTok username or TikTok profile URL.');
    }
    username = url.pathname.split('/').find((part) => part.startsWith('@')) || '';
  }
  username = username.replace(/^@/, '');
  if (!/^[a-zA-Z0-9_.]{1,24}$/.test(username)) throw new TypeError('Enter the creator’s TikTok username first.');
  return username;
}

function idString(value) {
  if (typeof value === 'bigint') return value > 0n ? value.toString() : '';
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? String(value) : '';
  return typeof value === 'string' && /^[1-9]\d{0,39}$/.test(value) ? value : '';
}

function catalogTime(value) {
  const number = typeof value === 'string' ? Date.parse(value) : Number(value);
  return Number.isFinite(number) && number > 0 && number <= Date.now() + 60_000 ? number : 0;
}

function normalizeCatalog(payload) {
  const list = Array.isArray(payload) ? payload
    : payload?.gifts ?? payload?.data?.gifts ?? payload?.response?.gifts ?? [];
  if (!Array.isArray(list)) return [];
  const result = new Map();
  for (const row of list) {
    if (!row || typeof row !== 'object') continue;
    const id = idString(row.id ?? row.giftId ?? row.gift_id);
    const name = row.name ?? row.giftName ?? row.gift_name;
    const coins = Number(row.coins ?? row.diamond_count ?? row.diamondCount ?? 0);
    if (!id || typeof name !== 'string' || !name.trim() || name.length > 120 || !Number.isSafeInteger(coins) || coins < 0 || coins > 10_000_000) continue;
    const rawImage = typeof row.image === 'string' ? row.image
      : row.image?.url_list?.[0] ?? row.image?.urlList?.[0]
        ?? row.icon?.url_list?.[0] ?? row.imageUrl ?? '';
    const image = typeof rawImage === 'string' && rawImage.length <= 4096 && /^https:\/\//i.test(rawImage) ? rawImage : '';
    result.set(id, { id, name: name.trim(), coins, image });
  }
  return [...result.values()].sort((a, b) => a.coins - b.coins || a.name.localeCompare(b.name, 'en'));
}

function errorKind(error) {
  const name = String(error?.name || '');
  const message = String(error?.message || error || '');
  const code = Number(error?.statusCode ?? error?.status ?? error?.response?.status ?? error?.response?.statusCode);
  if (name === 'SignatureRateLimitError' || code === 429 || /rate.?limit|too many requests/i.test(message)) return 'rate-limit';
  if (code === 401 || code === 403 || /PremiumFeature|AuthenticatedWebSocketConnection/.test(name)
    || /(?:invalid|missing|expired|requires?|provide).*api.?key|unauthori[sz]ed|forbidden|premium endpoint|authentication required/i.test(message)) return 'auth';
  if (name === 'UserOfflineError' || /not (?:currently )?live|is offline|live (?:has )?ended|user.*offline/i.test(message)) return 'offline';
  return 'network';
}

function publicError(error, { catalog = false } = {}) {
  const kind = errorKind(error);
  if (kind === 'auth') return 'This connection needs the creator’s own Euler Stream API key. Add her key in Connection settings and try again.';
  if (kind === 'rate-limit') return 'The TikTok connection provider is temporarily rate limited. Wait before retrying, or add the creator’s own Euler Stream API key in Connection settings.';
  if (kind === 'offline') return catalog
    ? 'The creator is offline, so her gift list could not be refreshed. The last saved list is still available; refresh when she is LIVE.'
    : 'The creator is not LIVE yet. Waiting to reconnect.';
  return catalog
    ? 'The gift list could not be refreshed. Your saved list is still available. Check the internet connection and try Refresh gifts again.'
    : 'TikTok LIVE could not be reached. Check the internet connection; the studio will retry automatically.';
}

function hostIdFrom(info) {
  return idString(info?.owner?.id_str ?? info?.owner?.id ?? info?.ownerUserId ?? info?.owner_user_id
    ?? info?.room?.owner?.id_str ?? info?.room?.owner?.id ?? info?.data?.owner?.id_str ?? info?.data?.owner?.id);
}

async function defaultConnectorFactory(username, options) {
  const [connector, sdk] = await Promise.all([
    import('tiktok-live-connector'),
    import('tiktok-live-api-sdk'),
  ]);
  // An explicit provider instance avoids inheriting environment keys, custom
  // endpoints, or the connector's global cached client from another project.
  const eulerApiInstance = new sdk.default({
    basePath: 'https://api.eulerstream.com',
    apiKey: options.signApiKey || undefined,
    baseOptions: {
      timeout: 30_000,
      validateStatus: () => true,
      headers: { 'User-Agent': `tiktok-live-connector/${connector.VERSION} ${process.platform}` },
    },
  });
  return new connector.TikTokLiveConnection(username, {
    processInitialData: false,
    enableExtendedGiftInfo: false,
    authenticateWs: false,
    useMobile: false,
    eulerApiInstance,
    webClientOptions: { timeout: { request: 30_000 } },
  });
}

/** Local TikTok reception plus a separately refreshed, persisted gift catalog. */
export class LiveController extends EventEmitter {
  constructor({ getSettings = () => ({}), getApiKey = () => '', initialCatalog = {}, connectorFactory = defaultConnectorFactory } = {}) {
    super();
    if (typeof getSettings !== 'function' || typeof getApiKey !== 'function' || typeof connectorFactory !== 'function') throw new TypeError('Invalid connection setup.');
    this._getSettings = getSettings;
    this._getApiKey = getApiKey;
    this._factory = connectorFactory;
    const gifts = normalizeCatalog(initialCatalog.gifts);
    let cachedUsername = '';
    try { cachedUsername = usernameFrom(initialCatalog.username); } catch { /* Older caches had no owner metadata. */ }
    this._catalog = {
      gifts: gifts.length ? gifts : clone(STARTER_GIFTS),
      updatedAt: gifts.length ? catalogTime(initialCatalog.updatedAt) : 0,
      refreshing: false,
      error: null,
      source: gifts.length && initialCatalog.source !== 'starter' ? 'cached' : 'starter',
      username: cachedUsername,
      lastRoomId: idString(initialCatalog.lastRoomId),
    };
    this._status = { status: 'disconnected', message: 'Enter your TikTok username, then connect while you’re LIVE.', username: '' };
    this._username = '';
    this._apiKey = '';
    this._roomId = '';
    this._hostId = '';
    this._lastRooms = new Map();
    if (this._catalog.username && this._catalog.lastRoomId) {
      this._lastRooms.set(this._catalog.username.toLowerCase(), this._catalog.lastRoomId);
    }
    this._generation = 0;
    this._desired = false;
    this._connection = null;
    this._connectionPromise = null;
    this._detach = null;
    this._retryTimer = null;
    this._retryCount = 0;
    this._started = false;
    this._catalogTimer = null;
    this._refreshPromise = null;
    this._refreshUsername = '';
    this._lastRefreshAttempt = 0;
  }

  get status() { return clone(this._status); }
  get catalog() { return clone(this._catalog); }

  start() {
    if (this._started) return;
    this._started = true;
    // Starting the studio refreshes metadata only. It never starts a LIVE socket.
    void this.refreshGifts({ force: false });
    this._catalogTimer = setInterval(() => {
      if (Date.now() - this._catalog.updatedAt >= DAY_MS && Date.now() - this._lastRefreshAttempt >= HOUR_MS) {
        void this.refreshGifts({ force: false });
      }
    }, 60_000);
    this._catalogTimer.unref?.();
  }

  async stop() {
    this._started = false;
    if (this._catalogTimer) clearInterval(this._catalogTimer);
    this._catalogTimer = null;
    await this.disconnect();
  }

  async connect({ username, apiKey = '' } = {}) {
    const nextUsername = usernameFrom(username ?? this._getSettings().username);
    if (typeof apiKey !== 'string' || apiKey.length > 4096 || /[\r\n]/.test(apiKey)) throw new TypeError('Enter a valid creator-owned API key.');
    const nextKey = apiKey.trim();
    if (this._desired && nextUsername === this._username && nextKey === this._apiKey) {
      if (this._connectionPromise) return this._connectionPromise;
      if (this._status.status === 'connected') return this.status;
    }
    this._generation += 1;
    const generation = this._generation;
    this._desired = true;
    this._username = nextUsername;
    this._apiKey = nextKey;
    this._retryCount = 0;
    this._clearRetry();
    await this._closeConnection();
    if (generation !== this._generation || !this._desired) return this.status;
    return this._runConnect(generation);
  }

  async disconnect() {
    this._desired = false;
    this._generation += 1;
    this._clearRetry();
    await this._closeConnection();
    this._setStatus('disconnected', 'Disconnected from TikTok LIVE.');
    return this.status;
  }

  async _closeConnection() {
    const connection = this._connection;
    this._connection = null;
    this._detach?.();
    this._detach = null;
    this._roomId = '';
    this._hostId = '';
    if (connection) {
      try { await connection.disconnect(); } catch { /* A disconnected socket needs no further cleanup. */ }
    }
  }

  _runConnect(generation) {
    const promise = this._connectOnce(generation);
    this._connectionPromise = promise;
    void promise.finally(() => {
      if (this._connectionPromise === promise) this._connectionPromise = null;
    });
    return promise;
  }

  async _connectOnce(generation) {
    if (!this._desired || generation !== this._generation) return this.status;
    this._setStatus('connecting', `Connecting to @${this._username}…`);
    let connection;
    try {
      connection = await this._factory(this._username, {
        processInitialData: false,
        enableExtendedGiftInfo: false,
        signApiKey: this._apiKey,
      });
      if (!this._desired || generation !== this._generation) {
        try { await connection.disconnect(); } catch { /* Never publish a canceled connection. */ }
        return this.status;
      }
      this._detach?.();
      this._connection = connection;
      this._attach(connection, generation);
      const state = await connection.connect();
      if (!this._desired || generation !== this._generation || this._connection !== connection) {
        try { await connection.disconnect(); } catch { /* Late successful connection was canceled. */ }
        return this.status;
      }
      this._roomId = idString(state?.roomId ?? connection.roomId);
      this._hostId = hostIdFrom(state?.roomInfo ?? connection.roomInfo);
      if (this._roomId) this._lastRooms.set(this._username.toLowerCase(), this._roomId);
      this._retryCount = 0;
      this._clearRetry();
      this._setStatus('connected', `Connected to @${this._username}. Waiting for the selected gift.`);
      // A failing gift-catalog request must not take a working LIVE connection down.
      void this.refreshGifts({ force: true });
    } catch (error) {
      if (!this._desired || generation !== this._generation) return this.status;
      const kind = errorKind(error);
      if (kind === 'auth') {
        this._desired = false;
        this._clearRetry();
        this._setStatus('error', publicError(error));
      } else {
        this._setStatus('waiting', publicError(error));
        this._scheduleReconnect(generation, error);
      }
    }
    return this.status;
  }

  _attach(connection, generation) {
    const current = () => this._desired && generation === this._generation && this._connection === connection;
    const gift = (data) => {
      if (!current()) return;
      this.emit('gift', {
        data,
        roomId: this._roomId || idString(connection.roomId),
        hostId: this._hostId || hostIdFrom(connection.roomInfo),
      });
    };
    const disconnected = () => {
      if (!current()) return;
      this._setStatus('waiting', 'The TikTok LIVE connection closed. Reconnecting…');
      this._scheduleReconnect(generation);
    };
    const ended = () => {
      if (!current()) return;
      this._setStatus('waiting', 'This LIVE has ended. Waiting for the creator to go LIVE again.');
      this._scheduleReconnect(generation, { name: 'UserOfflineError' });
    };
    // Keep the listener attached to retired connections to absorb late transport
    // errors; it never logs raw errors that could contain request credentials.
    const error = (event) => {
      if (!current()) return;
      const exception = event?.exception ?? event;
      if (errorKind(exception) === 'auth') {
        this._desired = false;
        this._clearRetry();
        this._setStatus('error', publicError(exception));
        void this._closeConnection();
      }
    };
    connection.on('gift', gift);
    connection.on('disconnected', disconnected);
    connection.on('streamEnd', ended);
    connection.on('error', error);
    this._detach = () => {
      connection.removeListener('gift', gift);
      connection.removeListener('disconnected', disconnected);
      connection.removeListener('streamEnd', ended);
    };
  }

  _scheduleReconnect(generation, error) {
    if (!this._desired || generation !== this._generation || this._retryTimer) return;
    const kind = errorKind(error);
    const retryAfter = Number(error?.retryAfter);
    let delay = Math.min(60_000, 5_000 * 2 ** Math.min(this._retryCount, 4));
    if (kind === 'offline') delay = 60_000;
    if (kind === 'rate-limit') delay = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.max(60_000, Math.min(retryAfter * 1000, DAY_MS)) : 60_000;
    this._retryCount += 1;
    this._retryTimer = setTimeout(async () => {
      this._retryTimer = null;
      if (!this._desired || generation !== this._generation) return;
      await this._closeConnection();
      if (this._desired && generation === this._generation) void this._runConnect(generation);
    }, delay);
    this._retryTimer.unref?.();
  }

  _clearRetry() {
    if (this._retryTimer) clearTimeout(this._retryTimer);
    this._retryTimer = null;
  }

  _setStatus(status, message) {
    this._status = { status, message, username: this._username };
    this.emit('status', this.status);
  }

  async refreshGifts({ force = true } = {}) {
    let username;
    try { username = this._catalogUsername(); }
    catch {
      this._catalog.error = this._catalog.source === 'starter'
        ? 'Enter the creator’s TikTok username to refresh her gift list. Rose is available as a starter gift.'
        : 'Enter the creator’s TikTok username to refresh her gift list. The last saved list remains available.';
      this.emit('catalog', this.catalog);
      return this.catalog;
    }
    const sameCreator = !this._catalog.username || this._catalog.username.toLowerCase() === username.toLowerCase();
    if (!force && sameCreator && this._catalog.source !== 'starter' && this._catalog.updatedAt && Date.now() - this._catalog.updatedAt < DAY_MS) return this.catalog;
    if (this._refreshPromise) {
      if (this._refreshUsername === username) return this._refreshPromise;
      await this._refreshPromise;
      return this.refreshGifts({ force });
    }
    this._refreshUsername = username;
    const promise = this._refreshCatalog(username);
    this._refreshPromise = promise;
    try { return await promise; }
    finally {
      if (this._refreshPromise === promise) this._refreshPromise = null;
    }
  }

  async _refreshCatalog(username) {
    this._lastRefreshAttempt = Date.now();
    this._catalog.refreshing = true;
    this._catalog.error = null;
    this.emit('catalog', this.catalog);
    try {
      const connected = this._connection && this._username.toLowerCase() === username.toLowerCase()
        && (this._status.status === 'connected' || idString(this._connection.roomId));
      const savedKey = connected ? '' : await this._getApiKey();
      const creatorKey = this._username.toLowerCase() === username.toLowerCase() && this._apiKey
        ? this._apiKey : (typeof savedKey === 'string' ? savedKey.trim() : '');
      if (creatorKey.length > 4096 || /[\r\n]/.test(creatorKey)) throw new TypeError('Invalid creator-owned API key.');
      const connection = connected ? this._connection : await this._factory(username, {
        processInitialData: false,
        enableExtendedGiftInfo: false,
        signApiKey: creatorKey,
      });
      let roomId = connected ? (this._roomId || idString(connection.roomId)) : '';
      if (!roomId) {
        try { roomId = idString(await connection.fetchRoomId()); }
        catch (error) {
          roomId = this._lastRooms.get(username.toLowerCase()) || '';
          if (!roomId) throw error;
        }
      }
      if (!roomId) throw Object.assign(new Error('Creator is offline.'), { name: 'UserOfflineError' });
      this._lastRooms.set(username.toLowerCase(), roomId);
      if (connection.webClient) connection.webClient.roomId = roomId;
      const gifts = normalizeCatalog(await connection.fetchAvailableGifts());
      if (!gifts.length) throw new Error('TikTok returned an empty gift list.');
      // A late response from a previously selected creator must not replace the
      // active creator's list. Disconnecting alone does not invalidate metadata.
      if (this._isCurrentCatalogUsername(username)) {
        this._catalog.gifts = gifts;
        this._catalog.updatedAt = Date.now();
        this._catalog.source = 'live';
        this._catalog.username = username;
        this._catalog.lastRoomId = roomId;
      }
    } catch (error) {
      if (this._isCurrentCatalogUsername(username)) this._catalog.error = publicError(error, { catalog: true });
    } finally {
      this._catalog.refreshing = false;
      this.emit('catalog', this.catalog);
    }
    return this.catalog;
  }

  _catalogUsername() {
    return usernameFrom((this._desired && this._username) || this._getSettings().username || this._username);
  }

  _isCurrentCatalogUsername(username) {
    try { return this._catalogUsername().toLowerCase() === username.toLowerCase(); }
    catch { return false; }
  }
}
