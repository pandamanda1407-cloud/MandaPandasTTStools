import { EventEmitter } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';

const MARKER = /<meta\s+(?=[^>]*\bname\s*=\s*["']twinkle-overlay["'])(?=[^>]*\bcontent\s*=\s*["']creator-v1["'])[^>]*>/i;

function hostedOrigin(value) {
  let parsed;
  try { parsed = new URL(value); } catch { throw new TypeError('The hosted capture address is invalid.'); }
  if (parsed.protocol !== 'https:' || !/^[a-z0-9.-]+\.com$/i.test(parsed.hostname)
      || parsed.username || parsed.password || parsed.port || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new TypeError('The capture service needs its configured HTTPS .com address.');
  }
  return parsed.origin;
}

export class HostedCaptureController extends EventEmitter {
  constructor({ baseUrl, writeKey, getSnapshot, fetchImpl = globalThis.fetch, debounceMs = 100,
    heartbeatMs = 10000, requestTimeoutMs = 8000, retryBaseMs = 1000, retryMaxMs = 15000 } = {}) {
    super();
    this.baseUrl = hostedOrigin(baseUrl);
    if (typeof writeKey !== 'string' || writeKey.length < 32 || /[\r\n]/.test(writeKey)) throw new TypeError('The private capture connection is missing.');
    if (typeof getSnapshot !== 'function') throw new TypeError('The capture service needs the local goal state.');
    this._writeKey = writeKey;
    this.getSnapshot = getSnapshot;
    this.fetchImpl = fetchImpl;
    this.debounceMs = debounceMs;
    this.heartbeatMs = heartbeatMs;
    this.requestTimeoutMs = requestTimeoutMs;
    this.retryBaseMs = retryBaseMs;
    this.retryMaxMs = retryMaxMs;
    this._state = { status: 'stopped', url: null, temporary: false, hostname: new URL(this.baseUrl).hostname, message: 'Capture connection is not running.' };
    this._running = false;
    this._generation = 0;
    this._wanted = 0;
    this._sequence = 0;
    this._failures = 0;
    this._verified = false;
    this._timer = null;
    this._request = null;
    this._inFlight = null;
    this._snapshot = null;
  }

  get state() { return { ...this._state }; }
  _set(patch) { this._state = { ...this._state, ...patch }; this.emit('status', this.state); this.emit('change', this.state); }

  start() {
    if (this._running) return this._inFlight || Promise.resolve(this.state);
    this._running = true;
    ++this._generation;
    this._sessionId = randomUUID();
    this._sequence = 0;
    this._failures = 0;
    this._verified = false;
    this._snapshot = this.getSnapshot();
    ++this._wanted;
    this._set({ status: 'starting', url: null, message: 'Connecting your tree to its capture link.' });
    return this._pump();
  }

  update(snapshot) {
    this._snapshot = snapshot || this.getSnapshot();
    ++this._wanted;
    // An in-flight sync will flush the newest revision afterward. While a
    // retry is pending, incoming gifts must not shorten the failure backoff.
    if (this._running && !this._inFlight && (this._failures === 0 || !this._timer)) this._schedule(this.debounceMs);
  }

  _schedule(milliseconds) {
    clearTimeout(this._timer);
    if (!this._running) return;
    this._timer = setTimeout(() => { this._timer = null; void this._pump(); }, milliseconds);
    this._timer.unref?.();
  }

  async _fetch(url, options) {
    const request = new AbortController();
    this._request = request;
    const timer = setTimeout(() => request.abort(), this.requestTimeoutMs);
    try {
      const response = await this.fetchImpl(url, { redirect: 'manual', credentials: 'omit', cache: 'no-store', ...options, signal: request.signal });
      if (response.status !== 200 || response.redirected || (response.url && response.url !== url)) throw new Error('Capture response unavailable.');
      const body = await response.text();
      if (body.length > 1024 * 1024) throw new Error('Unexpected capture response.');
      return { response, body };
    } finally { clearTimeout(timer); if (this._request === request) this._request = null; }
  }

  _pump() {
    if (!this._running) return Promise.resolve(this.state);
    if (this._inFlight) return this._inFlight;
    const generation = this._generation;
    const revision = this._wanted;
    const snapshot = this._snapshot || this.getSnapshot();
    const sync = { sessionId: this._sessionId, sequence: ++this._sequence, nonce: randomBytes(24).toString('base64url') };
    let success = false;
    const work = (async () => {
      try {
        const posted = await this._fetch(`${this.baseUrl}/api/sync`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this._writeKey}` },
          body: JSON.stringify({ settings: snapshot.settings, goal: snapshot.goal, sync }),
        });
        if (generation !== this._generation || !this._running) return this.state;
        const receipt = JSON.parse(posted.body);
        if (!receipt.ok || receipt.receipt?.sessionId !== sync.sessionId
            || receipt.receipt?.sequence !== sync.sequence || receipt.receipt?.nonce !== sync.nonce
            || posted.response.headers.get('x-twinkle-sync') !== sync.nonce) throw new Error('The capture service did not confirm this update.');
        if (!this._verified) {
          this._set({ status: 'verifying', url: null, message: 'Checking that your .com capture page loads without signing in.' });
          const page = await this._fetch(`${this.baseUrl}/overlay`, { method: 'GET', headers: { Accept: 'text/html' } });
          if (generation !== this._generation || !this._running) return this.state;
          if (!/^text\/html(?:;|$)/i.test(page.response.headers.get('content-type') || '')
              || !MARKER.test(page.body) || page.response.headers.get('x-twinkle-sync') !== sync.nonce) throw new Error('The capture page could not be verified.');
          this._verified = true;
        }
        success = true;
        this._failures = 0;
        this._set({ status: 'ready', url: `${this.baseUrl}/overlay`, message: 'Your tree is connected. The capture link stays the same.' });
      } catch {
        if (generation !== this._generation || !this._running) return this.state;
        ++this._failures;
        this._set({ status: 'error', url: this._verified ? `${this.baseUrl}/overlay` : null,
          message: 'Reconnecting to the capture service. Your local gift goal is saved and will sync automatically.' });
      }
      return this.state;
    })();
    this._inFlight = work;
    void work.finally(() => {
      if (this._inFlight === work) this._inFlight = null;
      if (generation !== this._generation || !this._running) return;
      const retry = Math.min(this.retryMaxMs, this.retryBaseMs * 2 ** Math.min(this._failures - 1, 5));
      this._schedule(success ? (this._wanted > revision ? this.debounceMs : this.heartbeatMs) : retry);
    });
    return work;
  }

  stop() {
    this._running = false;
    ++this._generation;
    clearTimeout(this._timer);
    this._timer = null;
    this._request?.abort();
    this._request = null;
    this._inFlight = null;
    this._set({ status: 'stopped', url: null, message: 'Capture syncing is stopped. Your local gift goal is saved.' });
    return this.state;
  }
}

export default HostedCaptureController;
