import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open, readFile, realpath, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const GENERIC_ZIP_URL = 'https://github.com/pandamanda1407-cloud/MandaPandasTTStools/releases/download/creator-studio-download-v2/Twinkle-Creator-Studio-1.0.1-win-x64.zip';
export const CONFIGURED_ZIP_NAME = 'Twinkle-Creator-Studio-Windows.zip';
const CAPTURE_BASE_URL = 'https://nanu-twinkle-tree.onrender.com';
const MAX_CENTRAL_BYTES = 16 * 1024 * 1024;
const MAX_DOWNLOAD_BYTES = 512 * 1024 * 1024;

export function deriveDownloadCapability(writeKey) {
  return createHmac('sha256', writeKey).update('twinkle-download-v1').digest('hex');
}

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; ++bit) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function readExactly(handle, size, position) {
  const buffer = Buffer.alloc(size);
  let read = 0;
  while (read < size) {
    const result = await handle.read(buffer, read, size - read, position + read);
    if (!result.bytesRead) throw new Error('The app archive is incomplete.');
    read += result.bytesRead;
  }
  return buffer;
}

/** Read only the ZIP tail and bounded central directory, never the full app. */
export async function readZipDirectory(filename) {
  const handle = await open(filename, 'r');
  try {
    const { size } = await handle.stat();
    if (size < 22) throw new Error('The app archive is invalid.');
    const tailSize = Math.min(size, 22 + 65535);
    const tail = await readExactly(handle, tailSize, size - tailSize);
    let eocdIndex = -1;
    for (let index = tail.length - 22; index >= 0; --index) {
      if (tail.readUInt32LE(index) === 0x06054b50 && index + 22 + tail.readUInt16LE(index + 20) === tail.length) { eocdIndex = index; break; }
    }
    if (eocdIndex < 0) throw new Error('The app archive directory is missing.');
    const eocd = tail.subarray(eocdIndex);
    const count = eocd.readUInt16LE(10);
    const centralSize = eocd.readUInt32LE(12);
    const centralOffset = eocd.readUInt32LE(16);
    const eocdOffset = size - tailSize + eocdIndex;
    if (eocd.readUInt16LE(4) || eocd.readUInt16LE(6) || eocd.readUInt16LE(8) !== count
        || count === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff
        || centralSize > MAX_CENTRAL_BYTES || centralOffset + centralSize !== eocdOffset) {
      throw new Error('Unsupported app archive layout.');
    }
    const central = await readExactly(handle, centralSize, centralOffset);
    const entries = [];
    let offset = 0;
    for (let index = 0; index < count; ++index) {
      if (offset + 46 > central.length || central.readUInt32LE(offset) !== 0x02014b50) throw new Error('The app archive directory is invalid.');
      const nameLength = central.readUInt16LE(offset + 28);
      const length = 46 + nameLength + central.readUInt16LE(offset + 30) + central.readUInt16LE(offset + 32);
      if (offset + length > central.length) throw new Error('The app archive directory is incomplete.');
      const raw = central.subarray(offset, offset + length);
      const nameBytes = raw.subarray(46, 46 + nameLength);
      const name = nameBytes.toString('utf8');
      const localOffset = raw.readUInt32LE(42);
      const compressedSize = raw.readUInt32LE(20);
      if (localOffset === 0xffffffff || compressedSize === 0xffffffff || localOffset >= centralOffset
          || name.replaceAll('\\', '/').split('/').includes('..') || /^(?:[\\/]|[a-z]:)/i.test(name)) {
        throw new Error('Unsupported app archive entry.');
      }
      entries.push({ name, nameBytes, raw, localOffset, compressedSize, size: raw.readUInt32LE(24), method: raw.readUInt16LE(10), crc: raw.readUInt32LE(16) });
      offset += length;
    }
    if (offset !== central.length) throw new Error('The app archive directory has unexpected data.');
    return { entries, centralOffset, eocd };
  } finally { await handle.close(); }
}

/** Append a replacement config and rebuild directory references; preserve all other entries byte-for-byte. */
export async function patchRuntimeConfigZip({ inputPath, outputPath, runtimeConfig }) {
  const directory = await readZipDirectory(inputPath);
  const matches = directory.entries.filter((entry) => /(?:^|\/)resources\/runtime-config\.json$/i.test(entry.name.replaceAll('\\', '/')));
  if (matches.length !== 1) throw new Error('The app archive must contain exactly one runtime configuration.');
  const old = matches[0];
  const content = Buffer.from(`${JSON.stringify(runtimeConfig)}\n`);
  if (content.length > 32768) throw new Error('The runtime configuration is too large.');
  const crc = crc32(content);
  const local = Buffer.alloc(30 + old.nameBytes.length);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6);
  local.writeUInt16LE(0, 8); local.writeUInt16LE(old.raw.readUInt16LE(12), 10); local.writeUInt16LE(old.raw.readUInt16LE(14), 12);
  local.writeUInt32LE(crc, 14); local.writeUInt32LE(content.length, 18); local.writeUInt32LE(content.length, 22);
  local.writeUInt16LE(old.nameBytes.length, 26); old.nameBytes.copy(local, 30);
  const replacement = Buffer.alloc(46 + old.nameBytes.length);
  old.raw.copy(replacement, 0, 0, 46);
  replacement.writeUInt16LE(20, 6); replacement.writeUInt16LE(0x800, 8); replacement.writeUInt16LE(0, 10);
  replacement.writeUInt32LE(crc, 16); replacement.writeUInt32LE(content.length, 20); replacement.writeUInt32LE(content.length, 24);
  replacement.writeUInt16LE(old.nameBytes.length, 28); replacement.writeUInt16LE(0, 30); replacement.writeUInt16LE(0, 32);
  replacement.writeUInt16LE(0, 34); replacement.writeUInt32LE(directory.centralOffset, 42); old.nameBytes.copy(replacement, 46);
  const kept = directory.entries.filter((entry) => entry !== old);
  const centralSize = kept.reduce((sum, entry) => sum + entry.raw.length, 0) + replacement.length;
  const centralOffset = directory.centralOffset + local.length + content.length;
  if (centralOffset + centralSize >= 0xffffffff) throw new Error('The configured app archive is too large.');
  const eocd = Buffer.from(directory.eocd);
  eocd.writeUInt32LE(centralSize, 12); eocd.writeUInt32LE(centralOffset, 16);
  async function* bytes() {
    for await (const chunk of createReadStream(inputPath, { start: 0, end: directory.centralOffset - 1 })) yield chunk;
    yield local; yield content;
    for (const entry of kept) yield entry.raw;
    yield replacement; yield eocd;
  }
  await pipeline(Readable.from(bytes()), createWriteStream(outputPath, { flags: 'wx', mode: 0o600 }));
  return { entries: directory.entries.length, configPath: old.name };
}

async function existingFile(filename) {
  try { const info = await stat(filename); return info.isFile() && info.size > 22 ? info : null; }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

export function createDownloadHandler({ writeKey, publicDir, cacheDir = path.join(os.tmpdir(), 'twinkle-download-cache'), fetchImpl = globalThis.fetch } = {}) {
  const capability = deriveDownloadCapability(writeKey);
  const expected = Buffer.from(capability);
  const cacheId = createHmac('sha256', writeKey).update('configured-zip-cache-v2').digest('hex').slice(0, 24);
  const sourcePath = path.join(cacheDir, 'creator-studio-download-v2-generic.zip');
  const configuredPath = path.join(cacheDir, `creator-studio-${cacheId}.zip`);
  let preparing = null;
  async function prepare() {
    if (preparing) return preparing;
    preparing = (async () => {
      await mkdir(cacheDir, { recursive: true, mode: 0o700 });
      if (await existingFile(configuredPath)) return configuredPath;
      if (!(await existingFile(sourcePath))) {
        const temporary = `${sourcePath}.tmp-${randomUUID()}`;
        try {
          const signal = AbortSignal.timeout(90000);
          const response = await fetchImpl(GENERIC_ZIP_URL, { method: 'GET', redirect: 'follow', credentials: 'omit', signal });
          if (response.status !== 200 || !response.body || Number(response.headers.get('content-length')) > MAX_DOWNLOAD_BYTES) throw new Error('The public app package is unavailable.');
          let received = 0;
          const bound = new Transform({ transform(chunk, encoding, callback) { received += chunk.length; callback(received > MAX_DOWNLOAD_BYTES ? new Error('The app package is too large.') : null, chunk); } });
          await pipeline(Readable.fromWeb(response.body), bound, createWriteStream(temporary, { flags: 'wx', mode: 0o600 }), { signal });
          await readZipDirectory(temporary);
          await rename(temporary, sourcePath);
        } finally { await rm(temporary, { force: true }); }
      }
      const temporary = `${configuredPath}.tmp-${randomUUID()}`;
      try {
        await patchRuntimeConfigZip({ inputPath: sourcePath, outputPath: temporary,
          runtimeConfig: { baseUrl: CAPTURE_BASE_URL, writeKey } });
        await rename(temporary, configuredPath);
      } finally { await rm(temporary, { force: true }); }
      return configuredPath;
    })();
    try { return await preparing; } finally { preparing = null; }
  }

  async function handle(req, res, pathname) {
    if (!pathname.startsWith('/download/')) return false;
    const match = /^\/download\/([a-f0-9]{64})\/(.*)$/.exec(pathname);
    const provided = Buffer.from(match?.[1] || '');
    const allowed = match && provided.length === expected.length && timingSafeEqual(provided, expected);
    if (!allowed || !['', CONFIGURED_ZIP_NAME].includes(match[2])) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not found.'); return true;
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); res.end(); return true; }
    try {
      if (!match[2]) {
        const root = await realpath(publicDir);
        const pagePath = await realpath(path.join(root, 'download.html'));
        if (!pagePath.startsWith(`${root}${path.sep}`)) throw new Error('Download page unavailable.');
        const bytes = await readFile(pagePath);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': bytes.length });
        res.end(req.method === 'HEAD' ? undefined : bytes);
        if (req.method === 'GET') void prepare().catch(() => {});
        return true;
      }
      const filename = await prepare();
      const { size } = await stat(filename);
      let start = 0; let end = size - 1; let status = 200;
      if (req.headers.range) {
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
        if (!range || (!range[1] && !range[2])) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); res.end(); return true; }
        if (range[1]) { start = Number(range[1]); end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1; }
        else { const length = Number(range[2]); start = Math.max(0, size - length); }
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); res.end(); return true; }
        status = 206; res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
      }
      res.writeHead(status, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${CONFIGURED_ZIP_NAME}"`,
        'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes' });
      if (req.method === 'HEAD') res.end();
      else await pipeline(createReadStream(filename, { start, end }), res);
    } catch {
      if (!res.headersSent) { res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '10' }); res.end('The app download is preparing or temporarily unavailable. Please try again in a moment.'); }
      else if (!res.destroyed) res.end();
    }
    return true;
  }
  return { handle, prepare };
}
