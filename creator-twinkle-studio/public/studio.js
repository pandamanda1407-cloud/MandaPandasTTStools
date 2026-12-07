import './tree-renderer.js';

const $ = id => document.getElementById(id);
const tree = $('studio-tree');
const initialHash = location.hash.slice(1);
const hashParams = new URLSearchParams(initialHash);
const token = hashParams.get('token') || (initialHash && !initialHash.includes('=') ? initialHash : '') || sessionStorage.getItem('twinkle-admin-token') || '';
if (token) sessionStorage.setItem('twinkle-admin-token', token);
if (initialHash) history.replaceState(null, '', location.pathname + location.search);

let state = null;
let draftGift = null;
let goalDirty = false;
let usernameDirty = false;
let previewProgress = null;
let gifts = [];
let filteredGifts = [];
let requestSequence = 0;
let latestStateSequence = 0;
let pollFailures = 0;
let toastTimer;
let stopped = false;
let pollTimer;
let styleTimer;
let styleInFlight = false;
let pendingStyle = {};
let optimisticStyle = {};

const safeNumber = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const formatCount = value => Math.max(0, Math.floor(safeNumber(value))).toLocaleString();

function notify(message, error = false) {
  const toast = $('toast');
  toast.textContent = String(message);
  toast.classList.toggle('error', error);
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, error ? 6500 : 3500);
}

function showNotice(message) {
  $('notice').textContent = message;
  $('notice').hidden = !message;
}

async function request(path, body) {
  const sequence = ++requestSequence;
  if (!token) throw new Error('Open Twinkle Studio from the desktop app to use its controls.');
  const headers = { Authorization: `Bearer ${token}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(25000)
    });
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') throw new Error('That action took longer than expected. Check its status before trying again.');
    throw new Error('The desktop app is not responding. Keep the app open and try again.');
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) showNotice('This studio session is no longer active. Reopen Twinkle Studio from the desktop app.');
    throw new Error(typeof result.error === 'string' ? result.error : typeof result.message === 'string' ? result.message : `The action could not be completed (${response.status}).`);
  }
  return { result, sequence };
}

function acceptState(value, sequence = requestSequence) {
  if (!value?.settings || !value?.goal || sequence < latestStateSequence) return;
  latestStateSequence = sequence;
  state = { ...value, settings: { ...value.settings, ...optimisticStyle } };
  if (!goalDirty || !draftGift) {
    draftGift = normalizeGift(state.settings.gift);
    $('goal-quantity').value = String(state.settings.quantity || 100);
  }
  if (!usernameDirty && document.activeElement !== $('username')) $('username').value = String(state.settings.username || '');
  render();
}

async function action(button, path, body, success) {
  if (button?.dataset.busy === 'true') return null;
  if (button) { button.dataset.busy = 'true'; button.disabled = true; button.setAttribute('aria-busy', 'true'); }
  try {
    const { result, sequence } = await request(path, body);
    acceptState(result, sequence);
    if (success) notify(success);
    return result;
  } catch (error) {
    notify(error.message, true);
    return null;
  } finally {
    if (button) { delete button.dataset.busy; button.disabled = false; button.removeAttribute('aria-busy'); }
    renderButtonStates();
  }
}

function normalizeGift(gift) {
  if (!gift || typeof gift !== 'object') return null;
  const id = String(gift.id ?? gift.giftId ?? '').trim();
  const name = String(gift.name || gift.giftName || '').trim();
  if (!id || !name) return null;
  const price = Number(gift.coins ?? gift.diamondCount ?? gift.diamond_count);
  const image = gift.image?.urlList?.[0] || gift.image?.url_list?.[0] || gift.image || '';
  return { id, name, coins: Number.isFinite(price) && price >= 0 ? price : 0, image: safeImageUrl(image) };
}

function safeImageUrl(value) {
  if (typeof value !== 'string') return '';
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''; } catch { return ''; }
}

function giftSymbol(gift) {
  if (/^rose$/i.test(gift?.name || '')) return '🌹';
  if (/heart/i.test(gift?.name || '')) return '♥';
  if (/snow/i.test(gift?.name || '')) return '❄';
  return '✦';
}

function setGiftArt(container, gift) {
  container.replaceChildren();
  const image = safeImageUrl(gift?.image);
  if (image) {
    const img = document.createElement('img');
    img.src = image; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => { container.textContent = giftSymbol(gift); }, { once: true });
    container.append(img);
  } else container.textContent = giftSymbol(gift);
}

function renderDraftGift() {
  $('gift-selected-name').textContent = draftGift?.name || 'Choose a gift';
  $('gift-selected-cost').textContent = draftGift ? `${formatCount(draftGift.coins)} ${draftGift.coins === 1 ? 'coin' : 'coins'} each` : 'Low cost to high';
  setGiftArt($('gift-selected-art'), draftGift);
}

function renderGiftOptions() {
  const query = $('gift-search').value.trim().toLocaleLowerCase();
  filteredGifts = gifts.filter(g => !query || g.name.toLocaleLowerCase().includes(query) || g.id === query);
  const fragment = document.createDocumentFragment();
  for (let index = 0; index < filteredGifts.length; index++) {
    const gift = filteredGifts[index];
    const option = document.createElement('button');
    option.type = 'button'; option.className = 'gift-option'; option.id = `gift-option-${index}`;
    option.setAttribute('role', 'option'); option.setAttribute('aria-selected', String(gift.id === draftGift?.id));
    option.dataset.giftIndex = String(index);
    const art = document.createElement('span'); art.className = 'gift-art'; art.setAttribute('aria-hidden', 'true'); setGiftArt(art, gift);
    const name = document.createElement('span'); name.className = 'gift-option-name'; name.textContent = gift.name;
    const coins = document.createElement('span'); coins.className = 'gift-option-coins'; coins.textContent = `${formatCount(gift.coins)} ${gift.coins === 1 ? 'coin' : 'coins'}`;
    option.append(art, name, coins); fragment.append(option);
  }
  $('gift-options').replaceChildren(fragment);
  $('gift-results-count').textContent = `${filteredGifts.length.toLocaleString()} gifts`;
  $('gift-empty').hidden = filteredGifts.length > 0;
  $('gift-empty').textContent = gifts.length ? 'No matching gifts. Try another name.' : 'Connect to your LIVE, then refresh the gift list.';
}

function openGiftPicker(open) {
  $('gift-dropdown').hidden = !open;
  $('gift-picker-button').setAttribute('aria-expanded', String(open));
  if (open) { renderGiftOptions(); $('gift-search').focus(); }
}

function selectGift(index) {
  const gift = filteredGifts[index];
  if (!gift) return;
  draftGift = { ...gift };
  goalDirty = true;
  renderDraftGift();
  openGiftPicker(false);
  $('gift-picker-button').focus();
}

function statusPill(id, text, tone = 'idle') {
  const pill = $(id);
  const dot = pill.querySelector('.status-dot');
  dot.className = `status-dot ${tone}`;
  pill.querySelector('span:last-child').textContent = text;
}

function updatedLabel(value) {
  const time = typeof value === 'string' && !/^\d+$/.test(value) ? Date.parse(value) : Number(value);
  if (!time || !Number.isFinite(time)) return '';
  const date = new Date(time);
  const today = date.toDateString() === new Date().toDateString();
  return today ? `today at ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function renderCatalog() {
  const catalog = state.catalog || {};
  const list = (Array.isArray(catalog.gifts) ? catalog.gifts : []).map(normalizeGift).filter(Boolean);
  const unique = new Map(list.map(g => [g.id, g]));
  if (!unique.size && state.settings.gift) {
    const current = normalizeGift(state.settings.gift);
    if (current) unique.set(current.id, current);
  }
  const next = [...unique.values()].sort((a, b) => a.coins - b.coins || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.id.localeCompare(b.id));
  const changed = JSON.stringify(next) !== JSON.stringify(gifts);
  gifts = next;
  if (changed && !$('gift-dropdown').hidden) renderGiftOptions();
  const updated = updatedLabel(catalog.updatedAt);
  if (catalog.refreshing) $('catalog-status').textContent = 'Refreshing gifts…';
  else if (catalog.source === 'starter' || !updated) $('catalog-status').textContent = 'Starter list · connect to load current gifts';
  else $('catalog-status').textContent = `Updates daily · last updated ${updated}`;
  $('catalog-error').hidden = !catalog.error;
  $('catalog-error').textContent = catalog.error ? `${String(catalog.error)}${gifts.length ? ' Your saved gifts are still available.' : ''}` : '';
}

function renderGoalStatus() {
  if (!state) return;
  const goal = state.goal;
  const target = Math.max(1, Number(goal.target || state.settings.quantity));
  const count = Math.min(target, Math.max(0, safeNumber(goal.count)));
  const progress = Math.max(0, Math.min(1, safeNumber(goal.progress, count / target)));
  $('active-goal-name').textContent = `${state.settings.gift?.name || 'Gift'} goal`;
  const strong = document.createElement('strong'); strong.textContent = formatCount(count);
  $('goal-progress-number').replaceChildren(strong, document.createTextNode(` / ${formatCount(target)}`));
  $('progress-fill').style.width = `${progress * 100}%`;
  $('progress-track').setAttribute('aria-valuenow', String(Math.round(progress * 100)));
  $('progress-track').setAttribute('aria-valuetext', `${formatCount(count)} of ${formatCount(target)} gifts`);
  $('progress-track').classList.toggle('complete', Boolean(goal.complete));
  let message;
  if (goal.complete && state.settings.autoReset && Number(goal.resetAt) > 0) {
    const seconds = Math.max(0, Math.ceil((Number(goal.resetAt) - Date.now()) / 1000));
    message = seconds > 0 ? `Fully lit · next goal starts in ${seconds}s` : 'Fully lit · starting the next goal…';
  } else if (goal.complete) message = 'Fully lit · press Reset when you’re ready';
  else message = `${formatCount(goal.remaining ?? target - count)} more needed to light the tree`;
  $('goal-status-text').textContent = message;
  $('reset-mode-help').textContent = state.settings.autoReset ? 'On: enjoy the fully lit tree for 10 seconds, then start again.' : 'Off: keep the tree lit until you press Reset.';
}

function verifiedCaptureUrl() {
  if (state?.capture?.status !== 'ready' || typeof state.capture.url !== 'string') return '';
  try {
    const url = new URL(state.capture.url);
    return url.protocol === 'https:' && url.hostname.endsWith('.com') && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

function renderCapture() {
  const capture = state.capture || {};
  const url = verifiedCaptureUrl();
  if (url) statusPill('capture-badge', 'Ready', '');
  else if (capture.status === 'starting' || capture.status === 'verifying') statusPill('capture-badge', capture.status === 'verifying' ? 'Verifying' : 'Connecting', 'connecting');
  else if (capture.status === 'error') statusPill('capture-badge', 'Needs attention', 'error');
  else statusPill('capture-badge', 'Not ready', 'idle');
  $('capture-url').value = url;
  $('capture-message').textContent = capture.message || (url ? 'Verified and ready. Add this link as a browser source in LIVE Studio.' : 'Your HTTPS .com link connects automatically when the app opens.');
}

function renderButtonStates() {
  if (!state) return;
  const connection = state.connection?.status || 'disconnected';
  const connected = ['connected', 'live'].includes(connection);
  const connecting = ['connecting', 'reconnecting', 'retrying'].includes(connection);
  $('connect-button').hidden = connected || connecting;
  $('disconnect-button').hidden = !(connected || connecting);
  if (!$('refresh-gifts').dataset.busy) $('refresh-gifts').disabled = Boolean(state.catalog?.refreshing);
  $('copy-capture').disabled = !verifiedCaptureUrl();
  const captureBusy = ['starting', 'verifying'].includes(state.capture?.status);
  if (!$('retry-capture').dataset.busy) $('retry-capture').disabled = captureBusy;
  if (!$('apply-goal').dataset.busy) $('apply-goal').disabled = !draftGift;
}

function render() {
  if (!state) return;
  tree.state = state;
  tree.previewProgress = previewProgress;
  renderDraftGift();
  renderCatalog();
  renderGoalStatus();
  const connection = state.connection || {};
  const connected = ['connected', 'live'].includes(connection.status);
  const connecting = ['connecting', 'reconnecting', 'retrying'].includes(connection.status);
  const attention = ['error', 'auth-required', 'blocked', 'rate-limited'].includes(connection.status);
  statusPill('connection-status', connected ? 'Connected' : connecting ? 'Connecting' : attention ? 'Needs attention' : connection.status === 'offline' ? 'Waiting for LIVE' : 'Not connected', connected ? '' : connecting ? 'connecting' : attention ? 'error' : 'idle');
  $('connection-message').textContent = connection.message || 'Go LIVE on TikTok, then connect your username here.';
  $('auto-reset').checked = Boolean(state.settings.autoReset);
  $('show-text').checked = Boolean(state.settings.showText);
  $('text-controls').classList.toggle('is-off', !state.settings.showText);
  for (const el of $('text-controls').querySelectorAll('input,select,button')) el.disabled = !state.settings.showText;
  $('text-font').value = state.settings.font || 'clean';
  const color = /^#[0-9a-f]{6}$/i.test(state.settings.textColor || '') ? state.settings.textColor : '#fff7ec';
  $('text-color').value = color;
  for (const swatch of document.querySelectorAll('[data-color]')) {
    const selected = swatch.dataset.color.toLowerCase() === color.toLowerCase();
    swatch.classList.toggle('selected', selected); swatch.setAttribute('aria-pressed', String(selected));
  }
  $('text-size').value = String(state.settings.textSize || 32);
  $('text-size-value').value = String(state.settings.textSize || 32);
  renderCapture();
  renderButtonStates();
}

function queueStyle(patch) {
  if (!state) return;
  pendingStyle = { ...pendingStyle, ...patch };
  optimisticStyle = { ...optimisticStyle, ...patch };
  state = { ...state, settings: { ...state.settings, ...patch } };
  render();
  clearTimeout(styleTimer);
  styleTimer = setTimeout(flushStyle, 160);
}

async function flushStyle() {
  if (styleInFlight || !Object.keys(pendingStyle).length) return;
  styleInFlight = true;
  const patch = pendingStyle;
  pendingStyle = {};
  try {
    const { result, sequence } = await request('/api/settings', { patch });
    for (const [key, value] of Object.entries(patch)) if (optimisticStyle[key] === value) delete optimisticStyle[key];
    acceptState(result, sequence);
  } catch (error) {
    for (const [key, value] of Object.entries(patch)) if (optimisticStyle[key] === value) delete optimisticStyle[key];
    notify(error.message, true);
    void refresh();
  } finally {
    styleInFlight = false;
    if (Object.keys(pendingStyle).length) void flushStyle();
  }
}

async function refresh() {
  try {
    const { result, sequence } = await request('/api/state');
    acceptState(result, sequence);
    pollFailures = 0;
    showNotice('');
  } catch (error) {
    pollFailures++;
    if (pollFailures >= 3 || !token) showNotice(error.message);
  }
}

async function poll() {
  await refresh();
  if (!stopped) pollTimer = setTimeout(poll, 1500);
}

$('gift-picker-button').addEventListener('click', () => openGiftPicker($('gift-dropdown').hidden));
$('gift-search').addEventListener('input', renderGiftOptions);
$('gift-search').addEventListener('keydown', event => {
  if (event.key === 'ArrowDown') { event.preventDefault(); $('gift-options').querySelector('button')?.focus(); }
  if (event.key === 'Escape') { openGiftPicker(false); $('gift-picker-button').focus(); }
});
$('gift-options').addEventListener('click', event => {
  const option = event.target.closest('[data-gift-index]');
  if (option) selectGift(Number(option.dataset.giftIndex));
});
$('gift-options').addEventListener('keydown', event => {
  const option = event.target.closest('[data-gift-index]');
  if (!option) return;
  if (event.key === 'ArrowDown') { event.preventDefault(); option.nextElementSibling?.focus(); }
  if (event.key === 'ArrowUp') { event.preventDefault(); if (option.previousElementSibling) option.previousElementSibling.focus(); else $('gift-search').focus(); }
  if (event.key === 'Escape') { openGiftPicker(false); $('gift-picker-button').focus(); }
});
document.addEventListener('click', event => { if (!$('gift-picker').contains(event.target)) openGiftPicker(false); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') openGiftPicker(false); });
$('goal-quantity').addEventListener('input', () => { goalDirty = true; });
$('username').addEventListener('input', () => { usernameDirty = true; });

$('connect-form').addEventListener('submit', async event => {
  event.preventDefault();
  const username = $('username').value.trim().replace(/^@/, '');
  if (!username) { $('username').focus(); return; }
  const body = { username };
  const apiKey = $('api-key').value.trim();
  if (apiKey) body.apiKey = apiKey;
  const result = await action($('connect-button'), '/api/connect', body);
  if (result) { $('api-key').value = ''; usernameDirty = false; }
});
$('disconnect-button').addEventListener('click', () => action($('disconnect-button'), '/api/disconnect', {}));
$('refresh-gifts').addEventListener('click', () => action($('refresh-gifts'), '/api/catalog/refresh', {}));

$('apply-goal').addEventListener('click', async () => {
  const quantity = Number($('goal-quantity').value);
  if (!draftGift) { openGiftPicker(true); return; }
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000000) { notify('Choose a whole-number gift goal from 1 to 1,000,000.', true); $('goal-quantity').focus(); return; }
  const result = await action($('apply-goal'), '/api/settings', { patch: { gift: draftGift, quantity }, resetGoal: true });
  if (result?.settings) { goalDirty = false; draftGift = normalizeGift(result.settings.gift); $('goal-quantity').value = String(result.settings.quantity); setPreview(null); render(); notify('Your new gift goal is ready.'); }
});
$('reset-goal').addEventListener('click', async () => {
  const result = await action($('reset-goal'), '/api/reset', {});
  if (result) { setPreview(null); notify('Gift goal reset to zero.'); }
});

$('auto-reset').addEventListener('change', event => queueStyle({ autoReset: event.target.checked }));
$('show-text').addEventListener('change', event => queueStyle({ showText: event.target.checked }));
$('text-font').addEventListener('change', event => queueStyle({ font: event.target.value }));
$('text-color').addEventListener('input', event => queueStyle({ textColor: event.target.value }));
$('text-size').addEventListener('input', event => queueStyle({ textSize: Number(event.target.value) }));
for (const button of document.querySelectorAll('[data-color]')) button.addEventListener('click', () => queueStyle({ textColor: button.dataset.color }));

function setPreview(value) {
  previewProgress = value;
  tree.previewProgress = value;
  const preview = typeof value === 'number';
  $('back-live').hidden = !preview;
  $('preview-badge').classList.toggle('is-preview', preview);
  $('preview-badge').replaceChildren();
  const dot = document.createElement('span'); dot.className = `status-dot${preview ? ' connecting' : ''}`;
  $('preview-badge').append(dot, document.createTextNode(preview ? `PREVIEW · ${Math.round(value * 100)}%` : 'LIVE VIEW'));
  for (const button of document.querySelectorAll('[data-preview]')) {
    const active = preview && Number(button.dataset.preview) / 100 === value;
    button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active));
  }
}
for (const button of document.querySelectorAll('[data-preview]')) button.addEventListener('click', () => setPreview(Number(button.dataset.preview) / 100));
$('back-live').addEventListener('click', () => setPreview(null));

$('retry-capture').addEventListener('click', () => action($('retry-capture'), '/api/capture/start', { mode: 'hosted' }));
$('copy-capture').addEventListener('click', async () => {
  const url = verifiedCaptureUrl();
  if (!url) return;
  try { await navigator.clipboard.writeText(url); notify('Capture link copied.'); }
  catch {
    $('capture-url').focus(); $('capture-url').select();
    if (document.execCommand('copy')) notify('Capture link copied.');
    else notify('The link is selected. Press Ctrl+C to copy it.');
  }
});

const goalStatusTimer = setInterval(() => { if (state?.goal?.complete) renderGoalStatus(); }, 500);
window.addEventListener('pagehide', () => { stopped = true; clearTimeout(pollTimer); clearTimeout(styleTimer); clearInterval(goalStatusTimer); });
window.addEventListener('pageshow', () => { if (stopped) { stopped = false; void poll(); } });
if (!token) showNotice('Open Twinkle Studio from the desktop app to connect gifts and save your settings.');
void poll();
