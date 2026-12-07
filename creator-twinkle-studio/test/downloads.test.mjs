import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { createHmac } from 'node:crypto';
import { crc32, readZipDirectory, patchRuntimeConfigZip, deriveDownloadCapability, GENERIC_ZIP_URL, CONFIGURED_ZIP_NAME } from '../capture/downloads.mjs';
import { createCaptureRelay } from '../capture/relay.mjs';

const KEY = 'test-only-download-key-not-a-real-secret-0000';

function smallZip(files) {
  const locals = []; const directory = []; let offset = 0;
  for (const { name, data, deflate = true } of files) {
    const bytes = Buffer.from(data); const compressed = deflate ? deflateRawSync(bytes) : bytes;
    const nameBytes = Buffer.from(name); const local = Buffer.alloc(30 + nameBytes.length);
    local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6); local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(crc32(bytes), 14); local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(bytes.length, 22); local.writeUInt16LE(nameBytes.length, 26); nameBytes.copy(local, 30);
    const central = Buffer.alloc(46 + nameBytes.length);
    central.writeUInt32LE(0x02014b50); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x800, 8); central.writeUInt16LE(deflate ? 8 : 0, 10);
    central.writeUInt32LE(crc32(bytes), 16); central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(bytes.length, 24); central.writeUInt16LE(nameBytes.length, 28); central.writeUInt32LE(offset, 42); nameBytes.copy(central, 46);
    locals.push(local, compressed); directory.push(central); offset += local.length + compressed.length;
  }
  const central = Buffer.concat(directory); const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(central.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, central, end]);
}

const generic = () => smallZip([
  { name: 'Twinkle Creator Studio.exe', data: 'MZ\0GENERIC-TEST-EXE\0'.repeat(100) },
  { name: 'resources/runtime-config.json', data: '{"baseUrl":"https://fake.example.com","writeKey":"CI-PLACEHOLDER"}' },
  { name: 'resources/LICENSE.txt', data: 'Preserve every other file.', deflate: false },
]);

async function extracted(filename) {
  const { entries } = await readZipDirectory(filename); const zip = await readFile(filename); const result = new Map();
  for (const entry of entries) {
    assert.equal(zip.readUInt32LE(entry.localOffset), 0x04034b50);
    const start = entry.localOffset + 30 + zip.readUInt16LE(entry.localOffset + 26) + zip.readUInt16LE(entry.localOffset + 28);
    const compressed = zip.subarray(start, start + entry.compressedSize);
    const bytes = entry.method === 8 ? inflateRawSync(compressed) : compressed;
    assert.equal(crc32(bytes), entry.crc); assert.equal(bytes.length, entry.size);
    result.set(entry.name, bytes);
  }
  return result;
}

async function folder(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'twinkle-download-test-'));
  t.after(() => rm(directory, { recursive: true, force: true })); return directory;
}

test('ZIP replacement preserves other entries and replaces the sole runtime configuration with valid CRCs', async (t) => {
  const directory = await folder(t); const source = path.join(directory, 'generic.zip'); const output = path.join(directory, 'configured.zip');
  await writeFile(source, generic());
  const configuration = { baseUrl: 'https://unit.example.com', writeKey: 'TEST-CONFIGURATION-ONLY' };
  const result = await patchRuntimeConfigZip({ inputPath: source, outputPath: output, runtimeConfig: configuration });
  assert.equal(result.entries, 3); assert.equal(result.configPath, 'resources/runtime-config.json');
  const before = await extracted(source); const after = await extracted(output);
  assert.deepEqual([...after.keys()].sort(), [...before.keys()].sort());
  assert.deepEqual(JSON.parse(after.get('resources/runtime-config.json')), configuration);
  for (const name of ['Twinkle Creator Studio.exe', 'resources/LICENSE.txt']) assert.deepEqual(after.get(name), before.get(name));
  const prior = await readZipDirectory(source); const next = await readZipDirectory(output);
  for (const entry of prior.entries.filter((e) => !e.name.endsWith('runtime-config.json'))) assert.deepEqual(next.entries.find((e) => e.name === entry.name).raw, entry.raw);
});

test('ZIP preparation rejects missing, duplicate, corrupt, and traversing layouts', async (t) => {
  const directory = await folder(t);
  for (const [index, bytes] of [
    smallZip([{ name: 'app.exe', data: 'MZ' }]),
    smallZip([{ name: 'resources/runtime-config.json', data: '{}' }, { name: 'other/resources/runtime-config.json', data: '{}' }]),
    Buffer.from('not a zip'),
    smallZip([{ name: '../resources/runtime-config.json', data: '{}' }]),
  ].entries()) {
    const inputPath = path.join(directory, `bad-${index}.zip`); await writeFile(inputPath, bytes);
    await assert.rejects(patchRuntimeConfigZip({ inputPath, outputPath: path.join(directory, `out-${index}.zip`), runtimeConfig: {} }));
  }
});

test('private download serves a configured ZIP, HEAD and ranges; unauthorized routes cannot reveal it', async (t) => {
  const directory = await folder(t); const publicDir = path.join(directory, 'public'); await mkdir(publicDir);
  await writeFile(path.join(publicDir, 'download.html'), `<a href="${CONFIGURED_ZIP_NAME}">Download for Windows</a>`);
  let fetched = 0;
  const relay = await createCaptureRelay({ writeKey: KEY, publicDir, downloadOptions: { cacheDir: path.join(directory, 'cache'),
    fetchImpl: async (url) => { assert.equal(url, GENERIC_ZIP_URL); ++fetched; return new Response(generic()); } } });
  t.after(() => relay.close());
  const capability = deriveDownloadCapability(KEY);
  assert.equal(capability, createHmac('sha256', KEY).update('twinkle-download-v1').digest('hex'));
  assert.equal(capability.includes(KEY), false);
  const base = `${relay.url}/download/${capability}/`;
  for (const route of [`/download/${'0'.repeat(64)}/`, '/download.html', `/download/${capability}/resources/runtime-config.json`]) {
    const response = await fetch(relay.url + route); assert.equal(response.status, 404); assert.equal((await response.text()).includes(KEY), false);
  }
  assert.equal(fetched, 0);
  const page = await fetch(base); assert.equal(page.status, 200); assert.equal((await page.text()).includes(KEY), false);
  const response = await fetch(base + CONFIGURED_ZIP_NAME); assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/zip');
  assert.match(response.headers.get('content-disposition'), /^attachment; filename="Twinkle-Creator-Studio-Windows.zip"$/);
  const bytes = Buffer.from(await response.arrayBuffer()); const filename = path.join(directory, 'downloaded.zip'); await writeFile(filename, bytes);
  const files = await extracted(filename); const config = JSON.parse(files.get('resources/runtime-config.json'));
  assert.equal(config.baseUrl, 'https://nanu-twinkle-tree.onrender.com'); assert.equal(config.writeKey, KEY);
  const head = await fetch(base + CONFIGURED_ZIP_NAME, { method: 'HEAD' }); assert.equal(head.status, 200); assert.equal(Number(head.headers.get('content-length')), bytes.length); assert.equal((await head.arrayBuffer()).byteLength, 0);
  const range = await fetch(base + CONFIGURED_ZIP_NAME, { headers: { Range: 'bytes=0-15' } }); assert.equal(range.status, 206); assert.deepEqual(Buffer.from(await range.arrayBuffer()), bytes.subarray(0, 16));
  const invalid = await fetch(base + CONFIGURED_ZIP_NAME, { headers: { Range: 'bytes=9999999-' } }); assert.equal(invalid.status, 416);
  assert.equal(fetched, 1);
});

test('unavailable upstream produces a retryable generic 503 without printing private configuration', async (t) => {
  const directory = await folder(t);
  const relay = await createCaptureRelay({ writeKey: KEY, publicDir: directory, downloadOptions: { cacheDir: path.join(directory, 'cache'), fetchImpl: async () => new Response('', { status: 404 }) } });
  t.after(() => relay.close());
  const url = `${relay.url}/download/${deriveDownloadCapability(KEY)}/${CONFIGURED_ZIP_NAME}`;
  const response = await fetch(url); assert.equal(response.status, 503); assert.equal(response.headers.get('retry-after'), '10'); assert.equal((await response.text()).includes(KEY), false);
});
