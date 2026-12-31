import { billScreen, billsScreen, paymentScreen, payScreen } from './bills.js';
import { categoriesScreen, categoryScreen } from './categories.js';
import { today } from './dates.js';
import { catchUp } from './engine.js';
import { expenseScreen, extraScreen } from './entry.js';
import { expensesScreen } from './expenses.js';
import { homeScreen } from './home.js';
import { hasLanguage, language, t } from './language.js';
import { useCurrency } from './money.js';
import { keepOffline } from './offline.js';
import { onMove, route } from './route.js';
import {
  accountScreen, goalScreen, movedScreen, moveScreen, savingsScreen,
} from './savings.js';
import { settingsScreen } from './settings.js';
import { languageScreen, setupScreen } from './setup.js';
import { commit, current, load } from './store.js';
import { h, toast } from './ui.js';
import { checkInScreen, holdingScreen, wealthScreen } from './wealth.js';

// `typing` screens aren't redrawn while they're open, so nothing half-typed is lost.
// A screen draws nothing when what it was about is gone. Then `back` opens instead.
const SCREENS = {
  home: { draw: homeScreen, tab: 'home' },
  expenses: { draw: expensesScreen, tab: 'home' },
  expense: { draw: expenseScreen, typing: true },
  extra: { draw: extraScreen, typing: true },
  bills: { draw: billsScreen, tab: 'bills' },
  bill: { draw: billScreen, typing: true, back: 'bills' },
  pay: { draw: payScreen, typing: true, back: 'bills' },
  payment: { draw: paymentScreen, typing: true, back: 'bills' },
  savings: { draw: savingsScreen, tab: 'savings' },
  account: { draw: accountScreen, typing: true, back: 'savings' },
  goal: { draw: goalScreen, typing: true, back: 'savings' },
  move: { draw: moveScreen, typing: true, back: 'savings' },
  moved: { draw: movedScreen, typing: true, back: 'savings' },
  wealth: { draw: wealthScreen, tab: 'wealth' },
  checkin: { draw: checkInScreen, typing: true, back: 'wealth' },
  holding: { draw: holdingScreen, typing: true, back: 'wealth' },
  settings: { draw: settingsScreen, tab: 'settings' },
  categories: { draw: categoriesScreen, tab: 'settings' },
  category: { draw: categoryScreen, typing: true, back: 'categories' },
};
const TABS = {
  home: t`Home`, bills: t`Bills`, savings: t`Savings`, wealth: t`Wealth`, settings: t`Settings`,
};

const app = document.querySelector('#app');
let day = today();
let open = null;
let pickedLanguage = hasLanguage;

const tabs = active => h('nav', { 'aria-label': t`Main` },
  Object.entries(TABS).map(([id, name]) => h('a', {
    href: `#${id}`, ...(id === active && { 'aria-current': 'page' }),
  }, h('span', { className: `icon ${id}`, 'aria-hidden': 'true' }), name)));

function draw() {
  const budget = current();
  if (!budget) {
    const first = pickedLanguage ? 'setup' : 'language';
    if (open !== first) {
      app.replaceChildren(pickedLanguage ? setupScreen() : languageScreen(() => {
        pickedLanguage = true;
        draw();
      }));
    }
    open = first;
    return;
  }
  const switched = useCurrency(budget.currency);
  const { screen, id } = route();
  const { draw: make, tab, typing, back } = SCREENS[screen] ?? SCREENS.home;
  // What was being typed would mean something else in another currency.
  if (typing && open === location.hash && !switched) return;
  open = location.hash;
  const drawn = make(budget, id);
  if (!drawn) {
    location.replace(`#${back}`);
    return;
  }
  app.replaceChildren(drawn, ...(tab ? [tabs(tab)] : []));
  if (typing && !id) app.querySelector('input').focus();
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

document.documentElement.lang = language;

// Shown by start.js if the app gets no further than this.
document.querySelector('#loading').dataset.step = 'budget';

try {
  await load({
    changed: draw,
    failed: () => toast(t`That didn’t save, so it was undone. Please try again.`),
  });
  onMove(() => {
    draw();
    scrollTo(0, 0);
  });
  document.addEventListener('visibilitychange', checkDay);
  setInterval(checkDay, 60_000);
  newDay();
  // Asks the browser not to clear the budget when the device runs low on space.
  navigator.storage?.persist?.().catch(() => {});
  keepOffline(() => {
    if (app.querySelector('main.home')) draw();
  }).catch(console.error);
} catch (error) {
  console.error(error);
  app.replaceChildren(h('main', { className: 'home opening' },
    h('h1', {}, t`Your budget couldn’t be opened`),
    h('p', { className: 'label' }, t`It hasn’t been erased. Close other Spendable windows, then reload this page. Private windows may not allow saving.`),
    h('p', { className: 'hint' }, t`Details: ${error}`)));
}
