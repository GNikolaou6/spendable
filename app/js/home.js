// Just the number, and a way to add to it.

import { billCards } from './bills.js';
import { longDate, today } from './dates.js';
import { summary } from './engine.js';
import { backupCard } from './files.js';
import { t } from './language.js';
import { CURRENCIES, currencyNow, money, wholeMoney } from './money.js';
import { updateCard } from './offline.js';
import { h } from './ui.js';
import { wealthCard } from './wealth.js';

const addExpense = () => h('a', { className: 'button main', href: '#expense' }, t`Add expense`);

export function homeScreen(budget) {
  const { safe, end, days, perDay } = summary(budget, today());
  const { varies } = budget.pay;
  const { reminders, next } = billCards(budget);
  const over = safe < 0;
  // Going over is rounded up, so it never looks smaller than it is.
  const { one } = CURRENCIES[currencyNow()];
  const number = wholeMoney(over ? -Math.floor(safe / one) * one : safe);
  const note = safe <= 0 ? (varies ? t`Nothing left to spend until you add income` : t`Nothing left to spend until payday`)
    : days === 1 ? t`Payday is tomorrow`
      : perDay < one ? t`Less than ${money(one)} a day`
        : t`About ${wholeMoney(perDay)} a day`;

  return h('main', { className: 'home' },
    updateCard(), reminders, wealthCard(budget), backupCard(budget),
    h('div', { className: 'middle' },
      h('h1', { className: 'label' }, over ? t`Over by` : t`Safe to spend`),
      h('p', { className: `number${over ? ' over' : ''}${number.length > 12 ? ' longest' : number.length > 6 ? ' long' : ''}` }, number),
      h('p', { className: 'label' }, varies ? t`after the next ${days} days of bills` : t`until ${longDate(end)}`),
      h('p', { className: 'note' }, note)),
    next,
    varies ? h('div', { className: 'buttons' }, addExpense(), h('a', { className: 'button', href: '#extra' }, t`Add income`))
      : addExpense(),
    h('a', { className: 'button plain', href: '#expenses' },
      varies ? t`See expenses and income` : t`See expenses and extra money`));
}
