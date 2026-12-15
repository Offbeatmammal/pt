// Encrypted backups. The file is AES-256-GCM, keyed from a passphrase with PBKDF2-SHA-256.
// The passphrase is never stored; without it the file can't be read, by anyone.
//
// Where the file goes is the user's choice:
//  - Chrome/Edge on a computer: a save dialog; the chosen file can be remembered and updated in one tap
//    (put it in a OneDrive/Dropbox/iCloud Drive folder and the sync client does the rest).
//  - Phones: the share sheet ("Save to Files" → iCloud Drive, OneDrive, Dropbox, Google Drive...).
//  - Elsewhere: an ordinary download.

import { allEntries, importData, setValue, getValue } from './db.js';
import { exportableSettings, saveSetting } from './settings.js';
import { offerFile } from './dom.js';
import { dayKey } from './summary.js';

const FORMAT = 'pt-backup';
const VERSION = 1;
const ITERATIONS = 600000;
const HANDLE_KEY = 'backupFileHandle';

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

export async function encrypt(data, passphrase) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, ITERATIONS);
  const plain = new TextEncoder().encode(JSON.stringify(data));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);
  return JSON.stringify({
    format: FORMAT,
    version: VERSION,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: ITERATIONS, salt: b64.encode(salt) },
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
  const key = await deriveKey(passphrase, b64.decode(envelope.kdf.salt), iterations);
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
export async function saveBackup(passphrase, { link = false } = {}) {
  const text = await encrypt(await snapshot(), passphrase);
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

export async function updateLinkedFile(passphrase) {
  const handle = await linkedFile();
  if (!handle) return 'missing';
  const permission = await handle.requestPermission({ mode: 'readwrite' });
  if (permission !== 'granted') return 'cancelled';
  await writeHandle(handle, await encrypt(await snapshot(), passphrase));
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
  delete settings[HANDLE_KEY];
  await importData({ entries, settings }, mode);
  return entries.length;
}
