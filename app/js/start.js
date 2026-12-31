// A way out when the rest of the app can't start. It uses nothing from the other files,
// because one of them may be what's broken.

setTimeout(() => {
  const loading = document.querySelector('#loading');
  if (!loading) return;

  const note = loading.querySelector('.label');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'main';
  button.textContent = 'Load the app again';
  note.textContent = 'This is taking too long. Loading the app again doesn’t change your budget.';
  loading.append(button);

  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      // The offline copy may be the only one, so it's removed only with a connection.
      const answer = await fetch(`sw.js?${Date.now()}`, { cache: 'no-store' });
      if (!answer.ok) throw new Error(`sw.js: ${answer.status}`);
      const copies = (await caches.keys()).filter(name => name.startsWith('spendable-files-'));
      await Promise.all(copies.map(name => caches.delete(name)));
      const registration = await navigator.serviceWorker?.getRegistration();
      await registration?.unregister();
      location.reload();
    } catch (error) {
      console.error(error);
      note.textContent = 'That didn’t work. Check your connection, then try again.';
      button.disabled = false;
    }
  });
}, 8000);
