import {fork} from 'node:child_process';
import {withTeamLevelDance} from './team-level-renderer.mjs';
import {heartFeed,withHeartMe,withThanksPreview,checkStudio} from './heart-me.mjs';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {pathToFileURL} from 'node:url';

const artPaths = new Set([
  '/overlay', '/egg.css', '/clips.js', '/gift-menu.js', '/bird.js', '/motion.js',
  '/attempt-deck.js', '/living.js', '/egg.js', '/source-view.js', '/scene.js',
  '/preview','/style.css','/icon-192.png','/icon-512.png','/manifest.webmanifest','/studio-sw.js'
]);
const studioEntry=readFileSync(new URL('./studio.html',import.meta.url));
const clipPath = /^\/clips\/[a-zA-Z0-9_-]+\.(?:webp|png|json|webm|bin)$/;
const frameTypes = new Set(['image/webp', 'image/png']);
const maxFrameBytes = 196608;
const maxBatchBytes = 54 * 1024;
const eventTypes = new Set(['gift', 'badge', 'upgrade', 'catalog', 'command']);
const delay = (attempt, floor = 2500) => Math.min(60000, floor * 2 ** Math.min(attempt, 5));

// A commit at the Site followed by a lost response must retransmit the same
// deliveryIds. The spool also survives a process restart on the same disk.
class Outbox {
  constructor(path) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS pending (
        id INTEGER PRIMARY KEY, session TEXT NOT NULL, channel TEXT NOT NULL, data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS pending_feed ON pending(session,channel,id);`);
    this.insert = this.db.prepare('INSERT INTO pending (session,channel,data) VALUES (?,?,?)');
    this.read = this.db.prepare('SELECT id,data FROM pending WHERE session=? AND channel=? ORDER BY id LIMIT 40');
    this.remove = this.db.prepare('DELETE FROM pending WHERE session=? AND channel=? AND id<=?');
    this.feeds = this.db.prepare('SELECT DISTINCT session,channel FROM pending');
    this.drop = this.db.prepare('DELETE FROM pending WHERE session=? AND channel=?');
  }
  add(row, event) {
    this.insert.run(row.session, row.channel, JSON.stringify({...event, deliveryId: randomUUID()}));
  }
  batch(row) {
    const rows = this.read.all(row.session, row.channel);
    let bytes = 0;
    const batch = [];
    for (const record of rows) {
      bytes += Buffer.byteLength(record.data);
      if (batch.length && bytes > maxBatchBytes) break;
      batch.push(record);
    }
    return batch;
  }
  acknowledge(row, last) { this.remove.run(row.session, row.channel, last.id); }
  discardInactive(active) {
    for (const row of this.feeds.all()) {
      if (active.get(row.session)?.channel !== row.channel) this.drop.run(row.session, row.channel);
    }
  }
  close() { this.db.close(); }
}

function connector({channel, key}) {
  const env = {...process.env};
  for (const name of Object.keys(env)) if (name.startsWith('PHOENIX_')) delete env[name];
  if (key) env.SIGN_API_KEY = key;
  return fork(new URL('./live-worker.mjs', import.meta.url), [channel], {
    env, execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc']
  });
}

function feed(row, {call, outbox, spawnWorker, tickMs, hearts}) {
  let proc, watchdog, reconnect, stopped = false, attempt = 0;
  let phase = 'Connecting to @' + row.channel, sentPhase, sentAt = 0, posting = false;
  let sending = false, sendFailures = 0, nextSend = 0;
  const send = (action, fields) => call({action, session: row.session, channel: row.channel, ...fields});

  async function flush() {
    if (stopped || sending || Date.now() < nextSend) return;
    sending = true;
    try {
      while (!stopped) {
        const batch = outbox.batch(row);
        if (!batch.length) break;
        const events=batch.map(record => JSON.parse(record.data));
        await send('events', {events});
        if (stopped) break;
        hearts.delivered(row,events);
        outbox.acknowledge(row, batch.at(-1));
        sendFailures = 0;
      }
    } catch {
      nextSend = Date.now() + delay(sendFailures++, tickMs);
    } finally { sending = false; }
  }
  async function heartbeat() {
    if (stopped || posting || (phase === sentPhase && Date.now() - sentAt < 25000)) return;
    posting = true;
    const status = phase;
    try {
      await send('status', {status});
      sentPhase = status;
      sentAt = Date.now();
    } catch { /* The next heartbeat sends the current phase. */ }
    finally { posting = false; }
  }
  function enqueue(event) {
    if (!eventTypes.has(event.type)) return;
    if (event.type === 'catalog') {
      const gifts = Array.isArray(event.gifts) ? event.gifts : [];
      const catalogId = randomUUID(), size = 150, catalogParts = Math.ceil(gifts.length / size);
      for (let part = 0; part < catalogParts; part++) {
        outbox.add(row, {type: 'catalog', catalogId, catalogParts, catalogPart: part,
          gifts: gifts.slice(part * size, (part + 1) * size)});
      }
    } else {
      outbox.add(row, event);
    }
    void flush();
  }
  function open() {
    if (stopped) return;
    phase = 'Connecting to @' + row.channel;
    let child;
    function retry(message, minimum = 0) {
      if (stopped || proc !== child) return;
      clearTimeout(watchdog);
      proc = null;
      child?.kill();
      phase = message;
      reconnect = setTimeout(open, Math.min(2147483647, Math.max(minimum, delay(attempt++, 4000))));
    }
    try { child = spawnWorker(row); }
    catch { phase = 'Could not start the LIVE listener. Retrying.'; reconnect = setTimeout(open, delay(attempt++)); return; }
    proc = child;
    watchdog = setTimeout(() => retry('Connection timed out. Retrying.'), 45000);
    child.once('error', () => retry('Could not start the LIVE listener. Retrying.'));
    child.once('exit', () => retry('LIVE listener disconnected. Retrying.'));
    child.on('message', event => {
      if (stopped || proc !== child || !event) return;
      if (event.type === 'connected') {
        clearTimeout(watchdog); attempt = 0; phase = 'Connected to @' + row.channel;
      } else if (event.type === 'ended') {
        retry(event.message, Number(event.delay) || 0);
      } else {
        enqueue(event);
      }
    });
  }
  const timer = setInterval(() => { void flush(); void heartbeat(); }, tickMs);
  open();
  void flush();
  void heartbeat();
  return {
    row,
    stop() {
      stopped = true;
      clearInterval(timer); clearTimeout(watchdog); clearTimeout(reconnect);
      const child = proc; proc = null; child?.kill();
    }
  };
}

function respond(res, status, body = '') {
  if (res.destroyed || res.headersSent) return;
  res.writeHead(status, {'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8'});
  res.end(body);
}
async function frameBytes(req) {
  const parts = [];
  let size = 0;
  for await (const part of req.iterator({destroyOnReturn:false})) {
    size += part.length;
    if (size > maxFrameBytes) { req.resume(); return null; }
    parts.push(part);
  }
  return Buffer.concat(parts);
}

// LIVE Studio cannot sign into the owner dashboard. Only explicit read-only
// overlay resources and the protected frame-report endpoint use the relay.
async function overlayProxy(req, res, site, siteToken, fetcher, hearts) {
  if (!req.url?.startsWith('/') || req.url.startsWith('//')) return respond(res, 404);
  const url = new URL(req.url, 'http://local.invalid');
  const isRead = req.method === 'GET' || req.method === 'HEAD';
  const isFrame = req.method === 'POST' && url.pathname === '/perch-report';
  const isLive = url.pathname === '/live';
  if(isLive && (url.searchParams.get('mirror')==='1'||!req.headers['x-perch-reporter']))return respond(res,403);
  const isHook = ['POST','GET'].includes(req.method) && /^\/hook\/[a-f0-9]{48}\/[A-Za-z][A-Za-z0-9]{0,30}(?:\/trigger)?$/.test(url.pathname);
  if (!isHook && !isFrame && !(isRead && (isLive || artPaths.has(url.pathname) || clipPath.test(url.pathname)))) return respond(res, 404);

  const headers = {'accept-encoding': 'identity'};
  if (siteToken) headers['OAI-Sites-Authorization'] = 'Bearer ' + siteToken;
  if (isLive || isFrame) for (const name of ['x-perch-reporter','x-perch-source']) {
    if (typeof req.headers[name] === 'string') headers[name] = req.headers[name];
  }
  const extend=url.pathname==='/motion.js'||url.pathname==='/scene.js';
  if (isRead && !isLive && !extend) for (const name of ['range','if-none-match','if-modified-since']) {
    if (typeof req.headers[name] === 'string') headers[name] = req.headers[name];
  }
  let body;
  if (isHook && req.method === 'POST') {
    if (Number(req.headers['content-length']) > 12000) return respond(res,413);
    body = await frameBytes(req);
    if (body === null || body.length > 12000) return respond(res,413);
    headers['content-type'] = 'text/plain';
  }
  if (isFrame) {
    const type = req.headers['content-type']?.toLowerCase().split(';')[0].trim();
    if (!frameTypes.has(type)) return respond(res, 415);
    if (!headers['x-perch-reporter'] || !headers['x-perch-source']) return respond(res, 403);
    if (Number(req.headers['content-length']) > maxFrameBytes) return respond(res, 413);
    body = await frameBytes(req);
    if (body === null) return respond(res, 413);
    headers['content-type'] = type;
  }
  const target = new URL(url.pathname + url.search, site.origin);
  const cancel = new AbortController();
  const close = () => { if (!res.writableEnded) cancel.abort(); };
  res.on('close', close);
  try {
    const result = await fetcher(target, {method:req.method, body, headers, redirect:'error',
      signal:AbortSignal.any([cancel.signal, AbortSignal.timeout(45000)])});
    const pass = {'Cache-Control':'no-store', 'Referrer-Policy':'no-referrer', 'X-Content-Type-Options':'nosniff'};
    for (const name of ['content-type','accept-ranges','content-range','etag','last-modified']) {
      if (result.headers.has(name)) pass[name] = result.headers.get(name);
    }
    if (!isHook && !isLive && !isFrame && url.pathname !== '/overlay' && result.ok) {
      pass['Cache-Control'] = result.headers.get('cache-control') || 'public, max-age=300';
    }
    if (!result.headers.has('content-encoding') && result.headers.has('content-length')) {
      pass['content-length'] = result.headers.get('content-length');
    }
    if (isLive && result.ok) hearts.headers(req.headers['x-perch-reporter'],pass);
    if (extend && result.status === 200) {
      // Upstream validators and byte ranges describe the original script.
      const motionHeaders = {'Content-Type':'text/javascript; charset=utf-8',
        'Cache-Control':'no-cache', 'X-Content-Type-Options':'nosniff'};
      if (req.method === 'HEAD') {
        res.writeHead(200, motionHeaders);
        return res.end();
      }
      const original = await result.text();
      let script = original;
      if (url.pathname === '/motion.js') {
        try { script = withTeamLevelDance(original); }
        catch (error) { console.warn('Phoenix team dance:', error.message); }
        script=withHeartMe(script);
      } else script=withThanksPreview(script);
      res.writeHead(200, motionHeaders);
      return res.end(script);
    }
    res.writeHead(result.status, pass);
    if (!result.body || req.method === 'HEAD') return res.end();
    await pipeline(Readable.fromWeb(result.body), res);
  } finally { res.off('close', close); }
}

export async function startRelay({endpoint, secret, siteToken = '', port, spool,
  fetcher = fetch, spawnWorker = connector, tickMs = 1700, pollMs = 10000}) {
  const site = new URL(endpoint);
  if (!secret || site.username || site.password ||
      (site.protocol !== 'https:' && !['localhost','127.0.0.1','[::1]'].includes(site.hostname))) {
    throw Error('Phoenix relay configuration is incomplete.');
  }
  const hearts=heartFeed({channel:process.env.PHOENIX_HEART_CHANNEL,source:process.env.PHOENIX_HEART_SOURCE},randomUUID);
  const feeds = new Map(), outbox = new Outbox(spool);
  let syncing = false, stopped = false, ready = false;
  async function call(payload) {
    const headers = {'Content-Type':'application/json', 'Authorization':'Bearer ' + secret};
    if (siteToken) headers['OAI-Sites-Authorization'] = 'Bearer ' + siteToken;
    const result = await fetcher(site, {method:'POST', headers, body:JSON.stringify(payload),
      redirect:'error', signal:AbortSignal.timeout(10000)});
    if (!result.ok) throw Error('Site unavailable.');
    const json = await result.json();
    if (payload.action !== 'list' && json?.ok !== true) throw Error('Site did not acknowledge delivery.');
    return json;
  }
  async function sync() {
    if (syncing || stopped) return;
    syncing = true;
    try {
      const rows = await call({action:'list'});
      if (!Array.isArray(rows) || stopped) return;
      const active = new Map();
      for (const row of rows) {
        if (!row || typeof row.session !== 'string' || !row.session || typeof row.channel !== 'string' ||
            !/^[a-z0-9_.]{1,24}$/.test(row.channel) || active.has(row.session)) throw Error('Invalid session list.');
        active.set(row.session, row);
      }
      for (const [id, running] of feeds) {
        const next = active.get(id);
        if (!next || next.channel !== running.row.channel || next.key !== running.row.key) {
          running.stop(); feeds.delete(id);
        }
      }
      outbox.discardInactive(active);
      for (const [id, row] of active) {
        if (!feeds.has(id)) feeds.set(id, feed(row, {call, outbox, spawnWorker, tickMs, hearts}));
      }
      ready = true;
    } catch { ready = false; }
    finally { syncing = false; }
  }
  const server = createServer((req,res) => {
    const path=req.url?.split('?')[0];
    const read=req.method==='GET'||req.method==='HEAD';
    if(read && (path==='/'||path==='/studio')){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});
      return res.end(req.method==='HEAD'?undefined:studioEntry);
    }
    if (read && path==='/health') {
      return respond(res, 200, ready ? 'Phoenix relay ready' : 'Phoenix relay starting');
    }
    overlayProxy(req, res, site, siteToken, fetcher, hearts).catch(() => respond(res, 502, 'Overlay temporarily unavailable'));
  });
  await new Promise((resolve,reject) => { server.once('error',reject); server.listen(port,resolve); });
  const timer = setInterval(() => void sync(),pollMs);
  void sync();
  return {
    port:server.address().port,
    async close() {
      stopped = true; clearInterval(timer);
      for (const running of feeds.values()) running.stop();
      feeds.clear();
      await new Promise(resolve => server.close(resolve));
      outbox.close();
    }
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const relay = await startRelay({endpoint:process.env.PHOENIX_RELAY_URL,
    secret:process.env.PHOENIX_RELAY_SECRET, siteToken:process.env.PHOENIX_SITE_TOKEN,
    port:Number(process.env.PORT || 10000), spool:process.env.PHOENIX_SPOOL || join(tmpdir(),'phoenix-relay.sqlite')});
  void checkStudio({source:process.env.PHOENIX_HEART_SOURCE},process.env.RENDER_EXTERNAL_URL).catch(()=>{});
  for (const sig of ['SIGTERM','SIGINT']) process.once(sig, () => { void relay.close(); });
}
