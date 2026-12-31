// Opening without internet, new versions, and installing.

import { t } from './language.js';
import { h } from './ui.js';

const CHECK_EVERY = 60 * 60 * 1000;
// GitHub can take ten minutes to have every file of a new version ready.
const RETRY_AFTER = [2, 10, 60, 300, 600].map(seconds => seconds * 1000);

let ready = null;

// Stays on the screen until it's used. The next time the app opens, it updates by itself.
export const updateCard = () => ready && h('button', {
  type: 'button', className: 'card',
  onclick(event) {
    event.currentTarget.disabled = true;
    ready();
  },
}, h('span', { className: 'row' },
  h('span', {}, t`Update Spendable`),
  h('small', {}, t`A new version is ready. Your budget stays as it is.`)));

// `changed` runs when there's a new version to show.
export async function keepOffline(changed) {
  const workers = navigator.serviceWorker;
  // The preview at localhost always shows the latest files instead.
  if (!workers || location.hostname === 'localhost') return;

  // Tells a new version that this page works, so it waits. See sw.js.
  workers.addEventListener('message', event => event.ports[0]?.postMessage('started'));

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
    if (failures >= RETRY_AFTER.length) return;
    setTimeout(() => (registration?.active ? registration.update().catch(retry) : start()),
      RETRY_AFTER[failures++]);
  };
  const watch = worker => {
    if (!worker) return;
    worker.onstatechange = () => {
      // Without a controller this is the first visit, not a new version.
      if (worker.state === 'installed' && workers.controller) {
        ready = () => update(worker);
        changed();
      }
      // A file was missing or from another version, or the connection was lost.
      if (worker.state === 'redundant') retry();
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

const APPLE_STEPS = t`Tap the Share button, then Add to Home Screen.`;

// Shown at setup, so nobody enters everything twice.
export const installFirst = () => apple && !installed() && h('p', { className: 'hint' },
  t`On an iPhone or iPad, install the app before you start. ${APPLE_STEPS} The installed app keeps its own budget.`);

export function installSection() {
  if (installed()) return null;
  return h('section', {},
    h('h2', {}, t`Install`),
    h('p', { className: 'hint' }, t`Gives Spendable its own icon. It also works without internet.`),
    installPrompt ? h('button', {
      type: 'button',
      async onclick(event) {
        event.currentTarget.disabled = true;
        const prompt = installPrompt;
        installPrompt = null;
        await prompt.prompt();
      },
    }, t`Install Spendable`)
      : h('p', { className: 'hint' }, apple
        ? t`${APPLE_STEPS} The installed app starts empty, so save a backup here and restore it there.`
        : t`Open your browser’s menu and choose Install or Add to Home screen.`));
}
