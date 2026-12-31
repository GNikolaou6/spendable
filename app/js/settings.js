import { addDays, longDate, shortDate, today } from './dates.js';
import {
  changePaycheck, correctCurrent, makeRegular, makeVarying, nextPayday, PAY_EVERY, startedWithMoney,
} from './engine.js';
import { restoreButton, saveBackup } from './files.js';
import { plainMoney } from './money.js';
import { installSection, updateCard } from './offline.js';
import { arrived, paycheckFields } from './setup.js';
import { commit, current } from './store.js';
import { ask, checkBox, dateField, form, h, moneyField, toast } from './ui.js';

const done = async (change, text) => {
  if (await commit(change)) toast(text);
};

function nextPaycheck(budget) {
  // It has to arrive before the one after it.
  const following = addDays(budget.pay.slot, PAY_EVERY);
  const only = checkBox({ label: 'Only this one is different', checked: true });
  return h('section', {},
    h('h2', {}, 'Next paycheck'),
    form({
      button: 'Save paycheck',
      fields: [
        moneyField({ label: 'Amount', value: plainMoney(budget.pay.once ?? budget.pay.amount), positive: true }),
        dateField({
          label: 'Payday', value: nextPayday(budget),
          min: addDays(today(), 1), max: addDays(following, -1),
          outside: `Pick a date after today and before ${longDate(following)}`,
        }),
      ],
      extra: [only.node],
      submit: ([amount, date]) => done(
        b => changePaycheck(b, { amount, date, only: only.input.checked }), 'Paycheck saved'),
    }));
}

// Undo puts the whole budget back, because switching clears some amounts.
async function switchTo(change, text) {
  const before = current();
  if (await commit(change)) toast(text, { label: 'Undo', run: () => commit(() => before) });
}

const incomeVaries = () => h('section', {},
  h('h2', {}, 'Income that varies'),
  h('p', { className: 'hint' }, 'For when you’re not paid the same way every two weeks. You add income when you get it.'),
  h('button', {
    type: 'button',
    async onclick() {
      const sure = await ask({
        title: 'Does your income vary?', yes: 'Yes, it varies', no: 'Cancel',
        text: 'Paychecks will stop arriving by themselves. Bills due in the next 30 days will be set aside in full. Amounts you save from each paycheck will be cleared, and what your categories hold will come out once a month.',
      });
      if (sure) switchTo(b => makeVarying(b, today()), 'Add income when you get it');
    },
  }, 'My income varies'));

const regularPaychecks = () => h('section', {},
  h('h2', {}, 'Regular paychecks'),
  h('p', { className: 'hint' }, 'If you’re paid every two weeks now, Spendable can add your paychecks by itself.'),
  form({
    button: 'Use regular paychecks',
    fields: paycheckFields(),
    submit: ([amount, payday]) => (arrived(payday) ? null
      : switchTo(b => makeRegular(b, { amount, payday }), 'Your paychecks will be added by themselves')),
  }));

function thisPeriod(budget) {
  if (!startedWithMoney(budget)) return null;
  const period = budget.periods.at(-1);
  const first = period.id === 'start';
  return h('section', {},
    h('h2', {}, 'This pay period'),
    form({
      button: 'Save amount',
      fields: [moneyField({
        label: first ? 'What you started with' : `Paycheck on ${longDate(period.date)}`,
        value: plainMoney(period.amount),
        hint: first ? 'What you had when you set up the app.' : 'Change this if a different amount arrived.',
      })],
      submit: ([amount]) => done(b => correctCurrent(b, amount), 'Amount saved'),
    }));
}

const categories = () => h('section', {},
  h('h2', {}, 'Categories'),
  h('p', { className: 'hint' }, 'Add, rename or remove them, or let one hold money.'),
  h('a', { className: 'button', href: '#categories' }, 'Change categories'));

const backup = budget => h('section', {},
  h('h2', {}, 'Backup'),
  h('p', { className: 'hint' }, 'Your budget is only on this device. Save it to a file to keep it safe or to move it to another device. Keep a copy somewhere else too, in case you lose this device. Anyone with the file can read it, so keep it private.'),
  h('p', { className: 'hint' }, budget.backedUp
    ? `Last saved ${shortDate(budget.backedUp, today())}.` : 'You haven’t saved one yet.'),
  h('button', { type: 'button', className: 'main', onclick: saveBackup }, 'Save a backup'),
  restoreButton());

const startOver = () => h('section', {},
  h('h2', {}, 'Start over'),
  h('p', { className: 'hint' }, 'Erases your budget from this device and goes back to setup.'),
  h('button', {
    type: 'button', className: 'danger',
    async onclick() {
      const sure = await ask({
        title: 'Erase your budget?', yes: 'Erase it', no: 'Keep it',
        text: 'Everything you entered on this device will be gone. Without a backup, you can’t get it back.',
      });
      if (sure) commit(() => null);
    },
  }, 'Erase my budget'));

export const settingsScreen = budget => h('main', { className: 'settings' },
  h('h1', {}, 'Settings'), updateCard(), categories(),
  ...(budget.pay.varies ? [thisPeriod(budget), regularPaychecks()]
    : [nextPaycheck(budget), thisPeriod(budget), incomeVaries()]),
  installSection(), backup(budget), startOver());
