import { app, BrowserWindow, Menu, dialog, safeStorage, shell } from 'electron';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoalEngine } from './goal-engine.mjs';
import { LiveController } from './live-controller.mjs';
import { HostedCaptureController } from './hosted-capture.mjs';
import { createStudioServer } from './server.mjs';
import { readJson, createJsonWriter, createEncryptedSecretStore } from './persistence.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
app.setName('Twinkle Creator Studio');
if (process.env.TWINKLE_SMOKE_TEST === '1' && process.env.TWINKLE_SMOKE_DATA_DIR) {
  const smokeDataDir = path.resolve(process.env.TWINKLE_SMOKE_DATA_DIR);
  mkdirSync(smokeDataDir, {recursive: true});
  app.setPath('userData', smokeDataDir);
}
let window, servers, live, tunnel, saveGoal, engine, closing = false;
const hasLock = app.requestSingleInstanceLock();
if (!hasLock) app.quit();
else {
  app.on('second-instance', () => { if (window) { if (window.isMinimized()) window.restore(); window.show(); window.focus(); } });
  app.whenReady().then(start).catch(error => { dialog.showErrorBox('Twinkle Studio could not open', String(error.message || error)); app.quit(); });
}

async function start() {
  Menu.setApplicationMenu(null);
  const dataDir = app.getPath('userData');
  saveGoal = createJsonWriter(path.join(dataDir, 'goal.json'));
  const saveCatalog = createJsonWriter(path.join(dataDir, 'gifts.json'));
  const secrets = await createEncryptedSecretStore(path.join(dataDir, 'connections.encrypted.json'), safeStorage);
  engine = new GoalEngine({initialState: await readJson(path.join(dataDir, 'goal.json'))});
  live = new LiveController({getSettings: () => engine.snapshot().settings, getApiKey: () => secrets.get().liveApiKey || '', initialCatalog: await readJson(path.join(dataDir, 'gifts.json'))});
  live.on('gift', ({data,roomId,hostId}) => engine.ingestGift(data, {roomId,hostId}));
  live.on('catalog', catalog => { void saveCatalog(catalog).catch(() => {}); });
  const configFile = app.isPackaged ? path.join(process.resourcesPath, 'runtime-config.json') : path.join(root, 'private', 'runtime-config.json');
  const captureConfig = await readJson(configFile);
  tunnel = new HostedCaptureController({baseUrl: captureConfig.baseUrl || '', writeKey: captureConfig.writeKey || '', getSnapshot: () => engine.snapshot()});
  servers = await createStudioServer({
    engine, live, tunnel,
    getSecrets: secrets.get,
    saveSecrets: secrets.save,
    publicDir: path.join(root, 'public'),
    onPersist: state => saveGoal(state)
  });
  window = new BrowserWindow({
    width: 1220, height: 900, minWidth: 900, minHeight: 680,
    title: 'Twinkle Creator Studio', backgroundColor: '#081e26', show: false,
    autoHideMenuBar: true,
    webPreferences: {nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true}
  });
  const adminOrigin = new URL(servers.adminUrl).origin;
  window.webContents.setWindowOpenHandler(({url}) => { openHelp(url); return {action: 'deny'}; });
  window.webContents.on('will-navigate', (event, url) => {
    try { if (new URL(url).origin === adminOrigin) return; } catch {}
    event.preventDefault(); openHelp(url);
  });
  window.webContents.session.setPermissionRequestHandler((webContents, permission, callback) => {
    let local = false; try { local = new URL(webContents.getURL()).origin === adminOrigin; } catch {}
    callback(local && ['clipboard-sanitized-write'].includes(permission));
  });
  window.on('ready-to-show', () => window.show());
  window.on('closed', () => { window = null; });
  await window.loadURL(servers.adminUrl);
  if (process.env.TWINKLE_SMOKE_TEST !== '1') {
    live.start();
    void tunnel.start().catch(() => {});
  }
}

function openHelp(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' && ['www.eulerstream.com'].includes(parsed.hostname)) void shell.openExternal(parsed.href);
  } catch {}
}

app.on('window-all-closed', () => app.quit());
app.on('before-quit', event => {
  if (closing) return;
  closing = true; event.preventDefault();
  Promise.allSettled([
    Promise.resolve(live?.stop()),
    Promise.resolve(tunnel?.stop()),
    Promise.resolve(servers?.close()),
    engine && saveGoal ? saveGoal(engine.exportState()) : Promise.resolve()
  ]).finally(() => app.exit(0));
});
