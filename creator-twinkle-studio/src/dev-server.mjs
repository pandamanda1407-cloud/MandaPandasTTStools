import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoalEngine } from './goal-engine.mjs';
import { LiveController } from './live-controller.mjs';
import { HostedCaptureController } from './hosted-capture.mjs';
import { createStudioServer } from './server.mjs';
import { readJson, createJsonWriter } from './persistence.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = process.env.TWINKLE_DATA_DIR || path.join(root, '.dev-data');
const saveGoal = createJsonWriter(path.join(dataDir, 'goal.json'));
const saveCatalog = createJsonWriter(path.join(dataDir, 'gifts.json'));
const engine = new GoalEngine({initialState: await readJson(path.join(dataDir, 'goal.json'))});
let secrets = {}; // Development mode keeps keys only in memory. Desktop uses OS encryption.
const live = new LiveController({getSettings: () => engine.snapshot().settings, getApiKey: () => secrets.liveApiKey || '', initialCatalog: await readJson(path.join(dataDir, 'gifts.json'))});
live.on('gift', ({data,roomId,hostId}) => engine.ingestGift(data, {roomId,hostId}));
live.on('catalog', catalog => { void saveCatalog(catalog).catch(() => {}); });
const captureConfig = await readJson(path.join(root, 'private', 'runtime-config.json'));
const tunnel = new HostedCaptureController({baseUrl: captureConfig.baseUrl || '', writeKey: captureConfig.writeKey || '', getSnapshot: () => engine.snapshot()});
const server = await createStudioServer({engine,live,tunnel,publicDir:path.join(root,'public'), getSecrets:()=>({...secrets}),saveSecrets:async value=>{secrets={...value};},onPersist:saveGoal});
console.log(JSON.stringify({adminUrl:server.adminUrl,overlayLocalUrl:server.overlayLocalUrl}));
live.start();
for (const signal of ['SIGINT','SIGTERM']) process.on(signal, async()=>{await Promise.allSettled([live.stop(),tunnel.stop(),server.close(),saveGoal(engine.exportState())]);process.exit(0);});
