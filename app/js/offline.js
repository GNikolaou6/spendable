// Opening without internet, new versions, and installing.

import { h, toast } from './ui.js';

const CHECK_EVERY = 60 * 60 * 1000;
const RETRY_AFTER = [2000, 10000, 60000];

export async function keepOffline() {
  const workers = navigator.serviceWorker;
  // The preview at localhost always shows the latest files instead.
  if (!workers || location.hostname === 'localhost') return;

  let updating = false;
  workers.addEventListener('controllerchange', () => {
    if (updating) location.reload();
  });
  const update = worker => {
    updating = true;
    worker.postMessage('update');
  };

  let registration;
  let failures = 0;
  const retry = () => {
    if (failures < RETRY_AFTER.length) setTimeout(start, RETRY_AFTER[failures++]);
  };
  const watch = worker => {
    if (!worker) return;
    worker.onstatechange = () => {
      // Without a controller this is the first visit, not a new version.
      if (worker.state === 'installed' && workers.controller) {
        toast('A new version is ready', { label: 'Update', run: () => update(worker) });
      }
      // The first copy was cut short, for example by a lost connection.
      if (worker.state === 'redundant' && !registration.active) retry();
    };
  };
  async function start() {
    try {
      registration = await workers.register('sw.js', { updateViaCache: 'none' });
    } catch (error) {
      console.error(error);
      retry();
      return;
    }
    watch(registration.installing);
    registration.onupdatefound = () => watch(registration.installing);
  }

  await start();
  // The app was only just opened, so nothing is half-typed yet.
  if (registration?.waiting && workers.controller) {
    update(registration.waiting);
    return;
  }

  // An installed app can stay open for days.
  let checked = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || Date.now() - checked < CHECK_EVERY) return;
    checked = Date.now();
    registration?.update().catch(() => {});
  });
}

// ---------- Installing ----------

let installPrompt = null;
addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
});

const installed = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches;
// Only Apple's browsers have this. Their installed apps don't share data with the browser.
const apple = 'standalone' in navigator;

const APPLE_STEPS = 'Tap the Share button, then Add to Home Screen.';

// Shown at setup, so nobody enters everything twice.
export const installFirst = () => apple && !installed() && h('p', { className: 'hint' },
  `On an iPhone or iPad, install the app before you start. ${APPLE_STEPS} The installed app keeps its own budget.`);

export function installSection() {
  if (installed()) return null;
  return h('section', {},
    h('h2', {}, 'Install'),
    h('p', { className: 'hint' }, 'Gives Spendable its own icon. It also works without internet.'),
    installPrompt ? h('button', {
      type: 'button',
      async onclick(event) {
        event.currentTarget.disabled = true;
        const prompt = installPrompt;
        installPrompt = null;
        await prompt.prompt();
      },
    }, 'Install Spendable')
      : h('p', { className: 'hint' }, apple
        ? `${APPLE_STEPS} The installed app starts empty, so save a backup here and restore it there.`
        : 'Open your browser’s menu and choose Install or Add to Home screen.'));
}
