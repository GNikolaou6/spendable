// A way out when the rest of the app can't start. It says what's wrong and can replace
// every file of the app. It uses nothing from the other files, because one of them may be
// what's broken. The budget is only read here, never changed.
{
  const WAIT = 8000;
  const STORAGE_WAIT = 3000;

  // The key is the same as in language.js.
  let spanish = false;
  try {
    spanish = localStorage.getItem('spendable-language') === 'es';
  } catch { /* English */ }
  const say = (english, inSpanish) => (spanish ? inSpanish : english);

  addEventListener('DOMContentLoaded', () => {
    const loading = document.querySelector('#loading');
    if (!spanish || !loading) return;
    loading.querySelector('h1').textContent = 'Abriendo tu presupuesto…';
    loading.querySelector('.label').textContent = 'Si este mensaje no desaparece, una parte de la app no cargó. Revisa tu conexión y vuelve a cargar la página.';
  });

  const errors = [];
  addEventListener('error', event => {
    errors.push(event.message || `Didn’t load: ${event.target.src ?? event.target.href}`);
  }, true);
  addEventListener('unhandledrejection', event => errors.push(String(event.reason)));

  // What each file should be, from the newest version online.
  async function published() {
    const answer = await fetch(`sw.js?${Date.now()}`, { cache: 'no-store' });
    if (!answer.ok) throw new Error(`sw.js: ${answer.status}`);
    const text = await answer.text();
    return {
      version: text.match(/const VERSION = '(\w+)'/)[1],
      fingerprints: JSON.parse(text.match(/const FINGERPRINTS = (\{[^}]*\})/)[1]),
    };
  }

  async function isRight(file, fingerprint, cache) {
    const answer = await fetch(file, { cache });
    const digest = await crypto.subtle.digest('SHA-256', await answer.arrayBuffer());
    return fingerprint === `sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}`;
  }

  // Which files differ from the newest version. With `reload`, the browser's own saved
  // copies are replaced first.
  async function wrongFiles(fingerprints, cache = 'default') {
    const checked = await Promise.all(Object.entries(fingerprints)
      .map(async ([file, fingerprint]) => [file, await isRight(file, fingerprint, cache)]));
    return checked.filter(([, right]) => !right).map(([file]) => file);
  }

  const storageAnswers = () => new Promise(resolve => {
    setTimeout(() => resolve('no answer'), STORAGE_WAIT);
    const request = indexedDB.open('spendable');
    request.onerror = () => resolve(String(request.error));
    // Without a budget there's nothing to open, so nothing should be created either.
    request.onupgradeneeded = () => request.transaction.abort();
    request.onsuccess = () => {
      const read = request.result.transaction('app').objectStore('app').get('budget');
      read.onsuccess = () => resolve('ok');
      read.onerror = () => resolve(String(read.error));
    };
  });

  const make = (tag, className, text) =>
    Object.assign(document.createElement(tag), { className, textContent: text });

  async function explain(loading, note, details) {
    const [storage, files] = await Promise.all([
      storageAnswers(),
      published().then(async ({ version, fingerprints }) => {
        const wrong = await wrongFiles(fingerprints);
        return `${version.slice(0, 7)}, ${wrong.length ? `different: ${wrong.join(', ')}` : 'all match'}`;
      }).catch(String),
    ]);
    if (storage === 'no answer') {
      note.textContent = say(
        'Your browser isn’t letting the app read your budget. Close every Spendable window and tab, or restart your phone, then open the app again.',
        'Tu navegador no deja que la app lea tu presupuesto. Cierra todas las ventanas y pestañas de Spendable, o reinicia tu teléfono, y abre la app otra vez.');
    }
    details.textContent = `Files: ${files}. Storage: ${storage}. Stopped at: ${loading.dataset.step ?? 'files'}. ${
      errors.length ? `Errors: ${errors.join('; ')}` : 'No errors.'}`;
  }

  async function replaceFiles() {
    const { fingerprints } = await published();
    // Only now, because without a connection the offline copy is the only one.
    const copies = (await caches.keys()).filter(name => name.startsWith('spendable-files-'));
    await Promise.all(copies.map(name => caches.delete(name)));
    if ((await wrongFiles(fingerprints, 'reload')).length) return false;
    const registration = await navigator.serviceWorker?.getRegistration();
    await registration?.unregister();
    return true;
  }

  setTimeout(() => {
    const loading = document.querySelector('#loading');
    if (!loading) return;

    const note = loading.querySelector('.label');
    note.textContent = say('This is taking too long. Loading the app again doesn’t change your budget.',
      'Esto está tardando demasiado. Volver a cargar la app no cambia tu presupuesto.');
    const button = make('button', 'main', say('Load the app again', 'Volver a cargar la app'));
    const details = make('p', 'hint', say('Checking what’s wrong…', 'Buscando el problema…'));
    loading.append(button, details);
    explain(loading, note, details).catch(error => { details.textContent = String(error); });

    button.addEventListener('click', async () => {
      button.disabled = true;
      note.textContent = say('Loading…', 'Cargando…');
      try {
        if (await replaceFiles()) {
          location.reload();
          return;
        }
        note.textContent = say('The new version isn’t ready everywhere yet. Try again in 10 minutes. Your budget is unchanged.',
          'La versión nueva todavía no está lista en todas partes. Intenta de nuevo en 10 minutos. Tu presupuesto no cambió.');
      } catch (error) {
        console.error(error);
        note.textContent = say('That didn’t work. Check your connection, then try again.',
          'No funcionó. Revisa tu conexión e intenta de nuevo.');
      }
      button.disabled = false;
    });
  }, WAIT);
}
