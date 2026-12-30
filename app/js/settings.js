import { addDays, longDate, today } from './dates.js';
import { changePaycheck, correctCurrent, nextPayday, PAY_EVERY } from './engine.js';
import { plainMoney } from './money.js';
import { commit } from './store.js';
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

function thisPeriod(budget) {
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
  h('p', { className: 'hint' }, 'Add, rename or remove them, or let one hold money from each paycheck.'),
  h('a', { className: 'button', href: '#categories' }, 'Change categories'));

const startOver = () => h('section', {},
  h('h2', {}, 'Start over'),
  h('p', { className: 'hint' }, 'Erases your budget from this device and goes back to setup.'),
  h('button', {
    type: 'button', className: 'danger',
    async onclick() {
      const sure = await ask({
        title: 'Erase your budget?', yes: 'Erase it', no: 'Keep it',
        text: 'Everything you entered on this device will be gone. This can’t be undone.',
      });
      if (sure) commit(() => null);
    },
  }, 'Erase my budget'));

export const settingsScreen = budget => h('main', { className: 'settings' },
  h('h1', {}, 'Settings'), categories(), nextPaycheck(budget), thisPeriod(budget), startOver());
