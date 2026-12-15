// Everything is kept in this browser's IndexedDB. Nothing here talks to a network.
//
// entries: one record per logged event, keyed by id, indexed by time (t, epoch ms).
// kv:      settings and small bits of app state.

const DB_NAME = 'pt';
const DB_VERSION = 1;

let opening;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('entries')) {
        db.createObjectStore('entries', { keyPath: 'id' }).createIndex('t', 't');
      }
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}

function done(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function finished(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function store(name, mode = 'readonly') {
  const db = await open();
  return db.transaction(name, mode).objectStore(name);
}

function changed() {
  document.dispatchEvent(new CustomEvent('pt:data'));
}

export function newId() {
  return crypto.randomUUID();
}

export async function saveEntry(entry) {
  const record = { ...entry, id: entry.id || newId(), updated: Date.now() };
  await done((await store('entries', 'readwrite')).put(record));
  changed();
  return record;
}

export async function deleteEntry(id) {
  await done((await store('entries', 'readwrite')).delete(id));
  changed();
}

export async function entriesBetween(from, to) {
  const index = (await store('entries')).index('t');
  return done(index.getAll(IDBKeyRange.bound(from, to, false, true)));
}

export async function allEntries() {
  const index = (await store('entries')).index('t');
  return done(index.getAll());
}

export async function countEntries() {
  return done((await store('entries')).count());
}

export async function getValue(key) {
  return done((await store('kv')).get(key));
}

export async function setValue(key, value) {
  await done((await store('kv', 'readwrite')).put(value, key));
}

export async function allValues() {
  const kv = await store('kv');
  const [keys, values] = await Promise.all([done(kv.getAllKeys()), done(kv.getAll())]);
  return Object.fromEntries(keys.map((key, i) => [key, values[i]]));
}

// Replace or merge from a backup. Merge keeps current entries and adds or updates those in the backup.
export async function importData({ entries = [], settings = {} }, mode) {
  const db = await open();
  const tx = db.transaction(['entries', 'kv'], 'readwrite');
  const entryStore = tx.objectStore('entries');
  const kv = tx.objectStore('kv');
  if (mode === 'replace') {
    entryStore.clear();
    for (const [key, value] of Object.entries(settings)) kv.put(value, key);
  }
  for (const entry of entries) entryStore.put(entry);
  await finished(tx);
  changed();
}

export async function eraseEverything() {
  const db = await open();
  const tx = db.transaction(['entries', 'kv'], 'readwrite');
  tx.objectStore('entries').clear();
  tx.objectStore('kv').clear();
  await finished(tx);
  changed();
}
