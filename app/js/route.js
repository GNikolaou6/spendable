// Which screen is open, kept in the address so the phone's back button works.

let moved = false;

export const route = () => {
  const [screen, id] = location.hash.slice(1).split('/');
  return { screen, id };
};

export function onMove(run) {
  addEventListener('hashchange', () => {
    moved = true;
    run();
  });
}

// Closes a screen that was opened from another one.
export function leave() {
  if (moved) history.back();
  else location.replace('#home');
}
