import fs from 'node:fs/promises';
import path from 'node:path';

export async function readJson(file, fallback = {}) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') console.warn(`Could not read ${path.basename(file)}; using defaults.`); return fallback; }
}

export function createJsonWriter(file) {
  let queued = Promise.resolve();
  return (data) => {
    const serialized = JSON.stringify(data, null, 2);
    queued = queued.catch(() => {}).then(async () => {
      await fs.mkdir(path.dirname(file), {recursive: true});
      const temp = `${file}.pending`;
      await fs.writeFile(temp, serialized, {encoding: 'utf8', mode: 0o600});
      await fs.rename(temp, file);
    });
    return queued;
  };
}

export async function createEncryptedSecretStore(file, safeStorage) {
  let values = {};
  const stored = await readJson(file);
  if (stored.ciphertext) {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows credential encryption is unavailable. Please reopen the app in your normal Windows account.');
    try { values = JSON.parse(safeStorage.decryptString(Buffer.from(stored.ciphertext, 'base64'))); }
    catch { throw new Error('The saved connection keys belong to a different Windows account or cannot be read. The original file has been preserved.'); }
  }
  const write = createJsonWriter(file);
  return {
    get: () => ({...values}),
    async save(next) {
      if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows credential encryption is unavailable; connection keys were not saved.');
      const ciphertext = safeStorage.encryptString(JSON.stringify(next)).toString('base64');
      await write({version: 1, ciphertext});
      values = {...next};
    }
  };
}
