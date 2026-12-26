// Encrypted backups. The file is AES-256-GCM, keyed from a passphrase with PBKDF2-SHA-256.
// The passphrase is never stored; without it the file can't be read, by anyone.
//
// So later backups don't need the passphrase typed again, the key made from it can be kept on this device
// as a non-extractable CryptoKey: pt can use it to lock (and unlock) backups, but the browser won't hand the
// key itself to anyone, pt included. Anyone holding the phone could already read the diary, so this adds
// little; on any other device, restoring still needs the passphrase.
//
// Where the file goes is the user's choice:
//  - Chrome/Edge on a computer: a save dialog; the chosen file can be remembered and updated in one tap
//    (put it in a OneDrive/Dropbox/iCloud Drive folder and the sync client does the rest).
//  - Phones: the share sheet ("Save to Files" → iCloud Drive, OneDrive, Dropbox, Google Drive...).
//  - Elsewhere: an ordinary download.

import { allEntries, importData, setValue, getValue } from './db.js';
import { exportableSettings, saveSetting, DEVICE_ONLY } from './settings.js';
import { offerFile } from './dom.js';
import { dayKey } from './summary.js';
import { mergePads } from './pad-types.js';

const FORMAT = 'pt-backup';
const VERSION = 1;
const ITERATIONS = 600000;
const HANDLE_KEY = 'backupFileHandle';
const LOCK_KEY = 'backupKey';

const b64 = {
  encode(bytes) {
    let binary = '';
    for (const b of new Uint8Array(bytes)) binary += String.fromCharCode(b);
    return btoa(binary);
  },
  decode(str) {
    return Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
  },
};

async function deriveKey(passphrase, salt, iterations) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

// A lock is a derived key plus the salt and iteration count needed to derive it again from the passphrase.
export async function makeLock(passphrase, { remember = false } = {}) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const lock = { key: await deriveKey(passphrase, salt, ITERATIONS), salt, iterations: ITERATIONS };
  if (remember) {
    try {
      await setValue(LOCK_KEY, lock);
    } catch {
      // A browser that can't store keys just asks for the passphrase each time.
    }
  } else {
    await forgetLock();
  }
  return lock;
}

export async function savedLock() {
  const lock = await getValue(LOCK_KEY);
  return lock && lock.key instanceof CryptoKey ? lock : null;
}

export async function forgetLock() {
  await setValue(LOCK_KEY, null);
}

export async function encrypt(data, lock) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(data));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, lock.key, plain);
  return JSON.stringify({
    format: FORMAT,
    version: VERSION,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: lock.iterations, salt: b64.encode(lock.salt) },
    cipher: { name: 'AES-GCM', iv: b64.encode(iv) },
    data: b64.encode(cipher),
  });
}

export class BackupError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export function readEnvelope(text) {
  let envelope;
  try { envelope = JSON.parse(text); } catch { throw new BackupError('notBackup'); }
  if (envelope?.format !== FORMAT) throw new BackupError('notBackup');
  if (envelope.version > VERSION) throw new BackupError('tooNew');
  return envelope;
}

export async function decrypt(envelope, passphrase) {
  const iterations = Math.min(Math.max(Number(envelope.kdf.iterations) || ITERATIONS, 100000), 10000000);
  return decryptWith(envelope, await deriveKey(passphrase, b64.decode(envelope.kdf.salt), iterations));
}

// Opens a backup made with the key remembered on this device, without asking. Null if it wasn't.
export async function decryptWithSaved(envelope) {
  const lock = await savedLock();
  if (!lock || b64.encode(lock.salt) !== envelope.kdf?.salt) return null;
  try {
    return await decryptWith(envelope, lock.key);
  } catch {
    return null;
  }
}

async function decryptWith(envelope, key) {
  let plain;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64.decode(envelope.cipher.iv) }, key, b64.decode(envelope.data));
  } catch {
    throw new BackupError('wrongPassphrase');
  }
  return JSON.parse(new TextDecoder().decode(plain));
}

async function snapshot() {
  return {
    app: 'pt',
    createdAt: new Date().toISOString(),
    entries: await allEntries(),
    settings: exportableSettings(),
  };
}

function filename() {
  return `pt-backup-${dayKey(Date.now())}.json`;
}

export const canLinkFile = () => typeof window.showSaveFilePicker === 'function';

async function writeHandle(handle, text) {
  const writable = await handle.createWritable();
  await writable.write(text);
  await writable.close();
}

async function stamp() {
  await saveSetting('lastBackupAt', Date.now());
}

// Returns 'saved', 'shared', 'downloaded' or 'cancelled'.
export async function saveBackup(lock, { link = false } = {}) {
  const text = await encrypt(await snapshot(), lock);
  if (link && canLinkFile()) {
    let handle;
    try {
      handle = await window.showSaveFilePicker({
        suggestedName: 'pt-backup.json',
        types: [{ description: 'pt backup', accept: { 'application/json': ['.json'] } }],
      });
    } catch (err) {
      if (err.name === 'AbortError') return 'cancelled';
      throw err;
    }
    await writeHandle(handle, text);
    await setValue(HANDLE_KEY, handle);
    await stamp();
    return 'saved';
  }
  const result = await offerFile(new Blob([text], { type: 'application/json' }), filename(), 'pt backup');
  if (result !== 'cancelled') await stamp();
  return result;
}

export async function linkedFile() {
  if (!canLinkFile()) return null;
  return (await getValue(HANDLE_KEY)) || null;
}

export async function updateLinkedFile(lock) {
  const handle = await linkedFile();
  if (!handle) return 'missing';
  const permission = await handle.requestPermission({ mode: 'readwrite' });
  if (permission !== 'granted') return 'cancelled';
  await writeHandle(handle, await encrypt(await snapshot(), lock));
  await stamp();
  return 'saved';
}

export async function forgetLinkedFile() {
  await setValue(HANDLE_KEY, null);
}

export async function restore(data, mode) {
  if (data?.app !== 'pt' || !Array.isArray(data.entries)) throw new BackupError('notBackup');
  const entries = data.entries.filter((e) => e && typeof e.id === 'string' && Number.isFinite(e.t) && typeof e.type === 'string');
  const settings = data.settings && typeof data.settings === 'object' ? data.settings : {};
  for (const key of DEVICE_ONLY) delete settings[key];
  if (mode === 'merge') await mergePads(settings.padTypes);
  await importData({ entries, settings }, mode);
  return entries.length;
}
