// Keeps a complete copy of the app on the device, so it opens without internet.
//
// Publishing fills in the version and the fingerprint of every file (publish/stamp.py).
// That makes this file different every time, which is how a browser notices there is a
// new version. Each version has its own copy, and the fingerprints make sure that old
// and new files are never mixed in it.

const VERSION = 'dev';
const FINGERPRINTS = {};
const PREFIX = 'spendable-files-';
const COPY = PREFIX + VERSION;
const ANSWER_WITHIN = 3000;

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
  'icons/wealth.svg',
  'js/app.js',
  'js/backup.js',
  'js/bills.js',
  'js/categories.js',
  'js/dates.js',
  'js/defaults.js',
  'js/engine.js',
  'js/entry.js',
  'js/es.js',
  'js/expenses.js',
  'js/files.js',
  'js/home.js',
  'js/language.js',
  'js/money.js',
  'js/offline.js',
  'js/route.js',
  'js/savings.js',
  'js/settings.js',
  'js/setup.js',
  'js/start.js',
  'js/store.js',
  'js/ui.js',
  'js/wealth.js',
  'manifest.webmanifest',
  'styles.css',
];

// Saves nothing unless every file arrived and is from this version.
async function copyFiles() {
  const responses = await Promise.all(FILES.map(async file => {
    const response = await fetch(`${file}?v=${VERSION}`,
      { cache: 'reload', integrity: FINGERPRINTS[file] ?? '' });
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

// Pages that are open but where the app never started. They can't ask for the new
// version themselves, so they're moved to it.
let stuck = [];

const started = page => new Promise(resolve => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => resolve(true);
  setTimeout(() => resolve(false), ANSWER_WITHIN);
  page.postMessage('started?', [port2]);
});

async function findStuck() {
  const open = await clients.matchAll({ type: 'window', includeUncontrolled: true });
  const pages = open.filter(p => p.url.startsWith(registration.scope) && p.visibilityState === 'visible');
  const answers = await Promise.all(pages.map(started));
  stuck = pages.filter((page, i) => !answers[i]);
  if (stuck.length) skipWaiting();
}

async function answer(request) {
  const copy = await caches.open(COPY);
  return await copy.match(request, { ignoreSearch: true, ignoreVary: true })
    ?? (request.mode === 'navigate' ? await copy.match('./', { ignoreVary: true }) : null)
    ?? fetch(request);
}

addEventListener('install', event => event.waitUntil(copyFiles().then(findStuck)));
addEventListener('activate', event => {
  event.waitUntil(removeOldCopies());
  // Not waited for, because a page can only load once this has finished.
  for (const page of stuck) page.navigate(page.url).catch(() => {});
});
addEventListener('fetch', event => {
  const { method, url } = event.request;
  if (method === 'GET' && new URL(url).origin === location.origin) event.respondWith(answer(event.request));
});
// Otherwise a new version waits until the app asks for it or every window is closed.
addEventListener('message', event => {
  if (event.data === 'update') skipWaiting();
});
