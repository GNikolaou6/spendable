// The Bills tab, the screens behind it, and the bill cards on the home screen.

import { addDays, addMonths, longDate, shortDate, today } from './dates.js';
import {
  AHEAD_DAYS, billList, canUnsettle, editBill, newBill, removeItem, saveItem, setAside, settleBill, unsettleBill,
} from './engine.js';
import { money, plainMoney } from './money.js';
import { leave } from './route.js';
import { commit, current } from './store.js';
import { choiceField, dateField, form, h, moneyField, textField, titleBar, toast } from './ui.js';

const REPEAT_NAMES = [
  ['month', 'Every month'], ['week', 'Every week'], ['twoWeeks', 'Every 2 weeks'],
  ['threeMonths', 'Every 3 months'], ['sixMonths', 'Every 6 months'], ['year', 'Every year'],
  ['once', 'Only once'],
];
const PAID_SHOWN = 60;

function when({ days, due }) {
  if (days < 0) return days === -1 ? '1 day late' : `${-days} days late`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due ${shortDate(due, today())}`;
}

const details = bill => h('span', { className: 'row' },
  h('span', {}, bill.name),
  h('small', { className: bill.status },
    bill.status !== 'ahead' ? when(bill)
      : `${when(bill)}, ${bill.waits ? `set aside from ${shortDate(bill.waits, today())}` : `${money(bill.setAside)} set aside`}`));

async function settle(bill, how) {
  const { id, due, name } = bill;
  // Another window may have paid, changed or removed it since this screen opened.
  if (!current().bills.some(b => b.id === id && b.next === due)) {
    toast(`${name} was already paid or changed`);
    return;
  }
  if (await commit(b => settleBill(b, id, { paid: today(), due, ...how }))) {
    toast(how.skipped ? `${name} skipped` : `${name} marked paid`, {
      label: 'Undo', run: () => commit(b => unsettleBill(b, `${id}:${due}`)),
    });
  }
}

// ---------- Home ----------

let lastQuick = 0;

// Bills that need attention, or the next one coming up.
export function billCards(budget) {
  const bills = billList(budget, today());
  const urgent = bills.filter(b => b.status !== 'ahead');
  const shown = urgent.slice(0, 2).map(bill => h('div', { className: `card ${bill.status}` },
    h('a', { className: 'row', href: `#pay/${bill.id}` },
      h('span', {}, `${bill.name} ${money(bill.amount)}`),
      h('small', { className: bill.status }, when(bill))),
    h('button', {
      type: 'button', 'aria-label': `Mark ${bill.name} paid`,
      onclick() {
        // The next card moves up under the finger, so a double tap must not reach it.
        if (Date.now() - lastQuick < 700) return;
        lastQuick = Date.now();
        settle(bill, {});
      },
    }, 'Mark paid')));
  if (urgent.length > 2) {
    shown.push(h('a', { className: 'button plain', href: '#bills' }, `${urgent.length - 2} more to pay`));
  }

  const next = urgent.length ? null : bills[0];
  const first = !bills.length && !budget.payments.length;
  return {
    reminders: shown,
    next: next ? h('a', { className: 'card next', href: `#pay/${next.id}` }, details(next), money(next.amount))
      : first ? h('a', { className: 'card next', href: '#bill' },
        h('span', { className: 'row' }, h('span', {}, 'Add your bills'),
          h('small', {}, 'So this number leaves room for them')))
        : null,
  };
}

// ---------- The tab ----------

export function billsScreen(budget) {
  const bills = billList(budget, today());
  const since = addDays(today(), -PAID_SHOWN);
  const paid = budget.payments.filter(p => p.paid >= since)
    .sort((a, b) => (a.paid < b.paid ? 1 : a.paid > b.paid ? -1 : 0));

  return h('main', { className: 'bills' },
    h('h1', {}, 'Bills'),
    h('p', { className: 'lead' }, bills.length
      ? `${money(setAside(budget, today()))} set aside ${budget.pay.varies ? `for the next ${AHEAD_DAYS} days` : 'so far'}`
      : 'Add rent, phone, subscriptions and anything else with a due date.'),
    h('a', { className: 'button main', href: '#bill' }, 'Add bill'),
    bills.length > 0 && h('ul', {}, bills.map(bill => h('li', {},
      h('a', { href: `#pay/${bill.id}` }, details(bill), h('span', {}, money(bill.amount)))))),
    paid.length > 0 && h('div', { className: 'days' }, h('section', {},
      h('h2', {}, 'Paid lately'),
      h('ul', {}, paid.map(p => h('li', {}, h('a', { href: `#payment/${p.id}` },
        h('span', { className: 'row' }, h('span', {}, p.name),
          h('small', {}, `${p.skipped ? 'Skipped' : 'Paid'} ${shortDate(p.paid, today())}`)),
        h('span', {}, money(p.amount)))))))));
}

// ---------- Paying ----------

const paidField = (budget, value) => dateField({
  label: 'Paid on', value, min: budget.periods[0].date, max: today(),
  outside: `Pick a date from ${longDate(budget.periods[0].date)} to today`,
});

export function payScreen(budget, id) {
  const bill = billList(budget, today()).find(b => b.id === id);
  if (!bill) return null;
  const late = bill.status === 'late';
  return h('main', { className: 'entry' },
    titleBar(bill.name, leave),
    h('p', { className: 'lead' },
      `${late ? `${when(bill)}, was due ${shortDate(bill.due, today())}` : when(bill)}. ${money(bill.setAside)} of ${money(bill.amount)} is set aside.`),
    form({
      button: 'Mark paid',
      fields: [
        moneyField({ label: 'Amount', value: plainMoney(bill.amount), positive: true, big: true }),
        paidField(budget, today()),
      ],
      submit([amount, paid]) {
        leave();
        return settle(bill, { amount, paid });
      },
    }),
    h('button', {
      type: 'button',
      onclick(event) {
        event.currentTarget.disabled = true;
        leave();
        settle(bill, { skipped: true });
      },
    }, 'Skip this one'),
    h('a', { className: 'button plain', href: `#bill/${id}` }, 'Change or remove this bill'));
}

// A bill that was already paid or skipped.
export function paymentScreen(budget, id) {
  const payment = budget.payments.find(p => p.id === id);
  if (!payment) return null;
  const { name, due, skipped } = payment;
  return h('main', { className: 'entry' },
    titleBar(name, leave),
    h('p', { className: 'lead' }, `${skipped ? 'Skipped. It was' : 'It was'} due ${shortDate(due, today())}.`),
    !skipped && form({
      button: 'Save',
      fields: [
        moneyField({ label: 'Amount', value: plainMoney(payment.amount), positive: true, big: true }),
        paidField(budget, payment.paid),
      ],
      async submit([amount, paid]) {
        leave();
        if (await commit(b => saveItem(b, 'payments', { ...payment, amount, paid }))) toast('Changes saved');
      },
    }),
    canUnsettle(budget, payment) && h('button', {
      type: 'button',
      async onclick() {
        leave();
        if (await commit(b => unsettleBill(b, id))) toast(`${name} is unpaid again`);
      },
    }, skipped ? 'Don’t skip it' : 'Mark as not paid'));
}

// ---------- Adding and changing ----------

export function billScreen(budget, id) {
  const bill = budget.bills.find(b => b.id === id);
  if (id && !bill) return null;
  const earliest = bill && bill.next < today() ? bill.next : today();
  return h('main', { className: 'entry' },
    titleBar(bill ? 'Change bill' : 'Add bill', leave),
    form({
      button: 'Save',
      fields: [
        textField({
          label: 'Name', value: bill?.name, placeholder: 'Rent', missing: 'Enter a name',
          hint: bill ? '' : 'Leave out credit card payments. What you buy with a card is already counted as an expense.',
        }),
        moneyField({ label: 'Amount', value: bill ? plainMoney(bill.amount) : '', positive: true }),
        dateField({
          label: 'Next due date', value: bill?.next, min: earliest, max: addMonths(today(), 24),
          hint: bill ? '' : 'If this one is already paid, pick the next date.',
          outside: 'Pick a date from today to two years from now',
        }),
        choiceField({ label: 'Repeats', value: bill?.repeat ?? 'month', options: REPEAT_NAMES }),
      ],
      async submit([name, amount, next, repeat]) {
        const values = { name, amount, next, repeat };
        const newId = crypto.randomUUID();
        leave();
        const saved = await commit(b => {
          if (!bill) return saveItem(b, 'bills', newBill(b, { id: newId, ...values }));
          const now = b.bills.find(x => x.id === id);
          return now ? saveItem(b, 'bills', editBill(now, values)) : b;
        });
        if (saved) toast(bill ? 'Changes saved' : `${name} added`);
      },
    }),
    bill && h('button', {
      type: 'button', className: 'danger',
      async onclick() {
        leave();
        if (await commit(b => removeItem(b, 'bills', id))) {
          toast(`${bill.name} removed`, { label: 'Undo', run: () => commit(b => saveItem(b, 'bills', bill)) });
        }
      },
    }, 'Remove bill'));
}
