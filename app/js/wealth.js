// The Wealth tab: what every account holds at the end of each month, and how it changed.

import { addMonthsTo, monthName, monthOf, today } from './dates.js';
import {
  difference, removeItem, saveItem, savingsSummary, wealthDue, wealthMonth, wealthMonths,
} from './engine.js';
import { capital, t } from './language.js';
import { money, percent, plainMoney } from './money.js';
import { leave } from './route.js';
import { commit } from './store.js';
import { choiceField, form, h, moneyField, textField, titleBar, toast } from './ui.js';

const KIND_NAMES = [
  ['bank', t`Bank account or cash`], ['retirement', t`Retirement`], ['investing', t`Investing`],
  ['other', t`Something else you own`], ['owed', t`Money you owe`],
];
const MONTHS_BACK = 36;
const LARGEST = 10_000_000_000;

async function save(change, text, undo = null) {
  leave();
  if (await commit(change)) toast(text, undo && { label: t`Undo`, run: () => commit(undo) });
}

// Accounts from the Savings tab are included, so nobody enters them twice.
const accountsNow = budget => [
  ...savingsSummary(budget).accounts.map(({ id, name, balance }) => ({ id, name, balance, kind: 'savings' })),
  ...budget.holdings.filter(a => !a.removed),
];

const nameOf = (budget, id) => [...budget.accounts, ...budget.holdings].find(a => a.id === id).name;

const kindOf = account => (account.kind === 'savings' ? t`From your Savings tab`
  : KIND_NAMES.find(([kind]) => kind === account.kind)[1]);

function changeText({ change, part }) {
  if (!change) return t`No change`;
  const size = `${money(Math.abs(change))}${part === null ? '' : ` (${percent(part)})`}`;
  return change > 0 ? t`Up ${size}` : t`Down ${size}`;
}

const color = change => (change > 0 ? 'in' : change < 0 ? 'over' : 'label');

const row = ({ href, name, note, amount }) => h('li', {}, h('a', { href },
  h('span', { className: 'row' }, h('span', {}, name), h('small', {}, note)),
  h('span', {}, amount)));

const freeMonths = budget => Array.from({ length: MONTHS_BACK }, (_, i) => addMonthsTo(monthOf(today()), -i))
  .filter(month => !budget.checkIns.some(c => c.id === month));

// ---------- Home ----------

export const wealthCard = budget => {
  const month = wealthDue(budget, today());
  return month && h('a', { className: 'card', href: `#checkin/${month}` },
    h('span', { className: 'row' },
      h('span', {}, t`Enter your ${monthName(month)} balances`),
      h('small', {}, t`To see how your wealth changed`)));
};

// ---------- The tab ----------

function latest(budget, months) {
  const now = months.at(-1);
  const first = months[0];
  const names = ids => ids.map(id => nameOf(budget, id)).join(', ');
  const parts = [
    h('p', { className: 'label' }, capital(monthName(now.id))),
    h('p', { className: `total${now.total < 0 ? ' over' : ''}` }, money(now.total)),
  ];
  if (!now.before) {
    parts.push(h('p', { className: 'hint' }, t`Next month you’ll see how much it changed.`));
    return h('div', {}, parts);
  }
  const before = monthName(now.before);
  parts.push(h('p', { className: color(now.change) }, t`${changeText(now)} since ${before}`));
  if (months.length > 2) {
    const all = difference(first.total, now.total);
    parts.push(h('p', { className: 'label' }, t`${changeText(all)} since ${monthName(first.id)}`));
  }
  if (now.added.length) {
    parts.push(h('p', { className: 'hint' },
      t`Part of this change is only because these weren’t counted in ${before}: ${names(now.added)}. To compare fairly, tap ${before} below and add them.`));
  }
  if (now.gone.length) {
    parts.push(h('p', { className: 'hint' },
      t`Part of this change is only because these aren’t counted any more: ${names(now.gone)}.`));
  }
  return h('div', {}, parts);
}

export function wealthScreen(budget) {
  const accounts = accountsNow(budget);
  const months = wealthMonths(budget);
  const due = wealthMonth(today());
  const isFree = !budget.checkIns.some(c => c.id === due);
  const another = freeMonths(budget).find(month => month < due);
  // Every account should be there before the first month is entered.
  const starting = !months.length && !budget.holdings.some(a => !a.removed);
  const add = h('a', { className: `button${starting ? ' main' : ''}`, href: '#holding' }, t`Add account`);
  const now = budget.checkIns.find(c => c.id === months.at(-1)?.id)?.amounts ?? {};
  const then = budget.checkIns.find(c => c.id === months.at(-1)?.before)?.amounts ?? {};
  const note = a => (a.id in now && a.id in then
    ? `${kindOf(a)}. ${changeText(difference(then[a.id], now[a.id]))}` : kindOf(a));
  const amount = a => (a.id in now ? money(a.kind === 'owed' ? -now[a.id] : now[a.id]) : '');

  return h('main', { className: 'wealth' },
    h('h1', {}, t`Wealth`),
    months.length ? latest(budget, months) : h('p', { className: 'lead' },
      t`Add all your accounts, such as retirement and investing. Then enter their balances once a month to see how much your total changed.`),
    starting && add,
    accounts.length > 0 && isFree && h('a', { className: `button${starting ? '' : ' main'}`, href: `#checkin/${due}` },
      t`Enter ${monthName(due)} balances`),
    accounts.length > 0 && h('section', {},
      h('h2', {}, t`Accounts`),
      h('ul', {}, accounts.map(a => row({
        href: a.kind === 'savings' ? `#account/${a.id}` : `#holding/${a.id}`,
        name: a.name, note: note(a), amount: amount(a),
      }))),
      !starting && add),
    months.length > 0 && h('section', {},
      h('h2', {}, t`Months`),
      h('ul', {}, [...months].reverse().map(m => row({
        href: `#checkin/${m.id}`, name: capital(monthName(m.id)), amount: money(m.total),
        note: m.before ? changeText(m) : t`Your first month`,
      }))),
      another && h('a', { className: 'button plain', href: `#checkin/${another}` }, t`Add an earlier month`)));
}

// ---------- Entering a month ----------

// What was typed before a different month was picked.
let kept = {};

export function checkInScreen(budget, month) {
  const typed = kept;
  kept = {};
  const existing = budget.checkIns.find(c => c.id === month);
  const free = freeMonths(budget);
  if (!existing && !free.includes(month)) return null;

  const months = wealthMonths(budget);
  const before = budget.checkIns.find(c => c.id === months.filter(m => m.id < month).at(-1)?.id);
  const past = months.some(m => m.id > month);
  const accounts = accountsNow(budget);
  // Accounts removed since then stay in the months they were part of.
  for (const id of Object.keys(existing?.amounts ?? {})) {
    if (!accounts.some(a => a.id === id)) {
      accounts.push({ kind: 'savings', ...budget.holdings.find(a => a.id === id), id, name: nameOf(budget, id) });
    }
  }
  if (!accounts.length) return null;

  const starting = accounts.map(({ id, kind, balance }) => {
    if (existing) return id in existing.amounts ? plainMoney(existing.amounts[id]) : '';
    return kind === 'savings' && month >= wealthMonth(today()) ? plainMoney(Math.max(0, balance)) : '';
  });
  const fields = accounts.map(({ id, name, kind }, i) => {
    const optional = past || Boolean(existing && !(id in existing.amounts));
    return moneyField({
      label: kind === 'owed' ? t`${name} (you owe)` : name,
      value: typed[id] ?? starting[i], optional, largest: LARGEST,
      hint: [
        !existing && starting[i] && t`Filled in from your Savings tab. Correct it if your bank shows something else.`,
        before && id in before.amounts && t`${money(before.amounts[id])} in ${monthName(before.id)}.`,
        optional && t`Leave empty to leave it out of this month.`,
      ].filter(Boolean).join(' '),
    });
  });

  const picker = choiceField({ label: t`Month`, value: month, options: free.map(m => [m, capital(monthName(m))]) });
  picker.input.addEventListener('change', () => {
    kept = Object.fromEntries(accounts.map((a, i) => [a.id, fields[i].input.value])
      .filter(([, text], i) => text !== starting[i]));
    location.replace(`#checkin/${picker.input.value}`);
  });

  return h('main', { className: 'entry' },
    titleBar(existing ? capital(monthName(month)) : t`Enter balances`, leave),
    !existing && picker.node,
    h('p', { className: 'hint' },
      t`Copy each balance from your bank or its app. Enter 0 if it’s empty. This doesn’t change your savings or safe to spend.`),
    form({
      button: t`Save`,
      fields,
      submit(values) {
        const amounts = Object.fromEntries(accounts.map((a, i) => [a.id, values[i]])
          .filter(([, amount]) => amount !== null));
        if (!Object.keys(amounts).length) {
          toast(t`Enter at least one balance`);
          return null;
        }
        return save(b => saveItem(b, 'checkIns', { id: month, amounts }), t`${monthName(month)} balances saved`,
          b => (existing ? saveItem(b, 'checkIns', existing) : removeItem(b, 'checkIns', month)));
      },
    }),
    existing && h('button', {
      type: 'button', className: 'danger',
      onclick(event) {
        event.currentTarget.disabled = true;
        save(b => removeItem(b, 'checkIns', month), t`${monthName(month)} removed`,
          b => saveItem(b, 'checkIns', existing));
      },
    }, t`Remove this month`));
}

// ---------- Accounts ----------

export function holdingScreen(budget, id) {
  const holding = budget.holdings.find(a => a.id === id && !a.removed);
  if (id && !holding) return null;
  const others = accountsNow(budget).filter(a => a.id !== id);
  const newId = crypto.randomUUID();
  const owed = holding?.kind === 'owed';
  // Switching between owning and owing would turn every past month around.
  const kinds = KIND_NAMES.filter(([kind]) => !holding || (kind === 'owed') === owed);

  return h('main', { className: 'entry' },
    titleBar(holding ? t`Change account` : t`Add account`, leave),
    !holding && h('p', { className: 'hint' },
      t`Accounts in your Savings tab are already included. You’ll enter this one’s balance with the others each month.`),
    form({
      button: t`Save`,
      fields: [
        textField({
          label: t`Account name`, value: holding?.name, placeholder: '401(k)', missing: t`Enter a name`,
          check: name => others.some(a => a.name.toLowerCase() === name.toLowerCase())
            && t`You already have an account with this name`,
        }),
        choiceField({ label: t`Type`, value: holding?.kind ?? 'retirement', options: kinds }),
      ],
      submit: ([name, kind]) => save(
        b => saveItem(b, 'holdings', { id: id ?? newId, name, kind, removed: false }),
        holding ? t`Changes saved` : t`${name} added`),
    }),
    holding && h('button', {
      type: 'button', className: 'danger',
      onclick(event) {
        event.currentTarget.disabled = true;
        const mark = removed => b => saveItem(b, 'holdings', { ...b.holdings.find(a => a.id === id), removed });
        save(mark(true), t`${holding.name} removed. Past months still count it`, mark(false));
      },
    }, t`Remove account`));
}
