// Keeps a complete copy of the app on the device, so it opens without internet.
//
// Publishing replaces 'dev' with the version being published. That makes this file
// different every time, which is how a browser notices there is a new version. Each
// version has its own copy, so old and new files are never mixed.

const VERSION = 'dev';
const PREFIX = 'spendable-files-';
const COPY = PREFIX + VERSION;

// Everything in this folder except this file. tests/files.test.js checks the list.
const FILES = [
  './',
  'icons/bills.svg',
  'icons/home.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-apple-180.png',
  'icons/icon-full-512.png',
  'icons/icon.svg',
  'icons/savings.svg',
  'icons/settings.svg',
  'js/app.js',
  'js/backup.js',
  'js/bills.js',
  'js/categories.js',
  'js/dates.js',
  'js/engine.js',
  'js/entry.js',
  'js/expenses.js',
  'js/files.js',
  'js/home.js',
  'js/money.js',
  'js/offline.js',
  'js/route.js',
  'js/savings.js',
  'js/settings.js',
  'js/setup.js',
  'js/store.js',
  'js/ui.js',
  'manifest.webmanifest',
  'styles.css',
];

// Saves nothing unless every file arrived.
async function copyFiles() {
  const responses = await Promise.all(FILES.map(async file => {
    const response = await fetch(`${file}?v=${VERSION}`, { cache: 'reload' });
    if (!response.ok) throw new Error(`${file}: ${response.status}`);
    return response;
  }));
  const copy = await caches.open(COPY);
  await Promise.all(FILES.map((file, i) => copy.put(file, responses[i])));
}

async function removeOldCopies() {
  const old = (await caches.keys()).filter(name => name.startsWith(PREFIX) && name !== COPY);
  await Promise.all(old.map(name => caches.delete(name)));
}

async function answer(request) {
  const copy = await caches.open(COPY);
  return await copy.match(request, { ignoreSearch: true, ignoreVary: true })
    ?? (request.mode === 'navigate' ? await copy.match('./', { ignoreVary: true }) : null)
    ?? fetch(request);
}

addEventListener('install', event => event.waitUntil(copyFiles()));
addEventListener('activate', event => event.waitUntil(removeOldCopies()));
addEventListener('fetch', event => {
  const { method, url } = event.request;
  if (method === 'GET' && new URL(url).origin === location.origin) event.respondWith(answer(event.request));
});
// A new version waits until the app asks for it or every window is closed.
addEventListener('message', event => {
  if (event.data === 'update') skipWaiting();
});
