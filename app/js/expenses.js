// Everything entered so far, newest first. Tap one to change or delete it.

import { addDays, longDate, shortDate, today } from './dates.js';
import { categoryName } from './defaults.js';
import { activity, summary } from './engine.js';
import { capital, t } from './language.js';
import { money } from './money.js';
import { h } from './ui.js';

const PAGE = 100;

function dayName(date) {
  if (date === today()) return t`Today`;
  if (date === addDays(today(), -1)) return t`Yesterday`;
  return capital(longDate(date));
}

export function expensesScreen(budget) {
  const { varies } = budget.pay;
  const { spent, date } = summary(budget, today());
  const names = new Map(budget.categories.map(c => [c.id, categoryName(c)]));
  const all = activity(budget);
  const rows = h('div', { className: 'days' });
  let shown = 0;
  let group = null;

  const more = h('button', { type: 'button', onclick: showMore }, t`Show older`);

  function showMore() {
    for (const item of all.slice(shown, shown + PAGE)) {
      if (group?.date !== item.date) {
        const list = h('ul', {});
        rows.append(h('section', {}, h('h2', {}, dayName(item.date)), list));
        group = { date: item.date, list };
      }
      const extra = item.list === 'extras';
      group.list.append(h('li', {}, h('a', { href: `#${extra ? 'extra' : 'expense'}/${item.id}` },
        h('span', {}, extra ? (varies ? t`Income` : t`Extra money`) : names.get(item.category)),
        h('span', { className: extra ? 'in' : '' }, `${extra ? '+' : ''}${money(item.amount)}`))));
    }
    shown += PAGE;
    more.hidden = shown >= all.length;
  }
  showMore();

  return h('main', { className: 'expenses' },
    h('h1', {}, t`Expenses`),
    h('p', { className: 'lead' },  varies ? t`${money(spent)} spent since ${shortDate(date, today())}`
      : t`${money(spent)} spent this pay period`),
    h('div', { className: 'buttons' },
      h('a', { className: 'button main', href: '#expense' }, t`Add expense`),
      h('a', { className: 'button', href: '#extra' }, varies ? t`Add income` : t`Extra money`)),
    all.length ? rows : h('p', { className: 'hint' }, t`Nothing here yet.`),
    more);
}
