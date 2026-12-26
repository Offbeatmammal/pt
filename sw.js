// Offline support. Caches the app's own files and nothing else; it never sees your entries.
// Bump VERSION with every release so installed copies pick up the new files.

const VERSION = 'pt-0.6.1';

const FILES = [
  './',
  'index.html',
  'provider/index.html',
  'manifest.webmanifest',
  'favicon.ico',
  'css/app.css',
  'js/app.js',
  'js/arm.js',
  'js/backup.js',
  'js/config.js',
  'js/db.js',
  'js/dialogs.js',
  'js/display.js',
  'js/dom.js',
  'js/entries.js',
  'js/export.js',
  'js/i18n.js',
  'js/ics.js',
  'js/icons.js',
  'js/install.js',
  'js/languages.js',
  'js/player.js',
  'js/provider.js',
  'js/qr.js',
  'js/routine.js',
  'js/routine-editor.js',
  'js/settings.js',
  'js/summary.js',
  'js/trends.js',
  'js/pads.js',
  'js/pad-types.js',
  'js/units.js',
  'js/zip.js',
  'js/views/exercise.js',
  'js/views/history.js',
  'js/views/settings.js',
  'js/views/shared.js',
  'js/views/today.js',
  'locales/en.json',
  'locales/en-US.json',
  'img/favicon.svg',
  'img/icon-192.png',
  'img/icon-512.png',
  'img/icon-maskable-512.png',
  'img/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    const page = /\/provider(\/(index\.html)?)?$/.test(url.pathname) ? 'provider/index.html' : 'index.html';
    event.respondWith(caches.match(page).then((cached) => cached || fetch(request)));
    return;
  }
  event.respondWith(caches.match(request, { ignoreSearch: true }).then((cached) => cached || fetch(request)));
});
