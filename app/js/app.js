import { today } from './dates.js';
import { catchUp } from './engine.js';
import { homeScreen } from './home.js';
import { settingsScreen } from './settings.js';
import { setupScreen } from './setup.js';
import { commit, current, load } from './store.js';
import { h, toast } from './ui.js';

const SCREENS = {
  home: { name: 'Home', draw: homeScreen },
  settings: { name: 'Settings', draw: settingsScreen },
};

const app = document.querySelector('#app');
let day = today();

const tabs = active => h('nav', { 'aria-label': 'Main' },
  Object.entries(SCREENS).map(([id, { name }]) => h('a', {
    href: `#${id}`, ...(id === active && { 'aria-current': 'page' }),
  }, h('span', { className: `icon ${id}`, 'aria-hidden': 'true' }), name)));

function draw() {
  const budget = current();
  if (!budget) {
    // Keep what is being typed if setup is already on screen.
    if (!app.querySelector('.setup')) app.replaceChildren(setupScreen());
    return;
  }
  const id = location.hash.slice(1) in SCREENS ? location.hash.slice(1) : 'home';
  app.replaceChildren(SCREENS[id].draw(budget), tabs(id));
}

// Adds paychecks that have arrived.
function newDay() {
  day = today();
  const budget = current();
  if (budget && catchUp(budget, day) !== budget) commit(b => b && catchUp(b, day));
  else draw();
}

const checkDay = () => {
  if (!document.hidden && today() !== day) newDay();
};

try {
  await load({
    changed: draw,
    failed: () => toast('That didn’t save, so it was undone. Please try again.'),
  });
  addEventListener('hashchange', () => {
    draw();
    scrollTo(0, 0);
  });
  document.addEventListener('visibilitychange', checkDay);
  setInterval(checkDay, 60_000);
  newDay();
  // Asks the browser not to clear the budget when the device runs low on space.
  navigator.storage?.persist?.().catch(() => {});
} catch (error) {
  console.error(error);
  app.replaceChildren(h('main', { className: 'home' },
    h('h1', {}, 'Your budget couldn’t be opened'),
    h('p', { className: 'label' }, 'It hasn’t been erased. Close other Spendable windows, then reload this page. Private windows may not allow saving.')));
}
