// Just the number, and a way to add to it.

import { billCards } from './bills.js';
import { longDate, today } from './dates.js';
import { summary } from './engine.js';
import { backupCard } from './files.js';
import { wholeDollars } from './money.js';
import { updateCard } from './offline.js';
import { h } from './ui.js';
import { wealthCard } from './wealth.js';

const addExpense = () => h('a', { className: 'button main', href: '#expense' }, 'Add expense');

export function homeScreen(budget) {
  const { safe, end, days, perDay } = summary(budget, today());
  const { varies } = budget.pay;
  const { reminders, next } = billCards(budget);
  const over = safe < 0;
  // Going over is rounded up, so it never looks smaller than it is.
  const number = wholeDollars(over ? -Math.floor(safe / 100) * 100 : safe);
  const note = safe <= 0 ? `Nothing left to spend until ${varies ? 'you add income' : 'payday'}`
    : days === 1 ? 'Payday is tomorrow'
      : perDay < 100 ? 'Less than $1 a day'
        : `About ${wholeDollars(perDay)} a day`;

  return h('main', { className: 'home' },
    updateCard(), reminders, wealthCard(budget), backupCard(budget),
    h('div', { className: 'middle' },
      h('h1', { className: 'label' }, over ? 'Over by' : 'Safe to spend'),
      h('p', { className: `number${over ? ' over' : ''}${number.length > 6 ? ' long' : ''}` }, number),
      h('p', { className: 'label' }, varies ? `after the next ${days} days of bills` : `until ${longDate(end)}`),
      h('p', { className: 'note' }, note)),
    next,
    varies ? h('div', { className: 'buttons' }, addExpense(), h('a', { className: 'button', href: '#extra' }, 'Add income'))
      : addExpense(),
    h('a', { className: 'button plain', href: '#expenses' }, `See expenses and ${varies ? 'income' : 'extra money'}`));
}
