import { addDays, longDate, shortDate, today } from './dates.js';
import {
  changeCurrency, changePaycheck, correctCurrent, makeRegular, makeVarying, nextPayday, PAY_EVERY, paydayAfter,
  startedWithMoney,
} from './engine.js';
import { restoreButton, saveBackup } from './files.js';
import { language, LANGUAGES, setLanguage, t } from './language.js';
import { CURRENCIES, currencyNow, money, plainMoney } from './money.js';
import { installSection, updateCard } from './offline.js';
import { PAY_NAMES, paycheckForm, pickForm } from './setup.js';
import { commit, current } from './store.js';
import { ask, checkBox, choiceField, dateField, form, h, moneyField, toast } from './ui.js';

const done = async (change, text) => {
  if (await commit(change)) toast(text);
};

function nextPaycheck(budget) {
  // It has to arrive before the one after it.
  const following = paydayAfter(budget);
  const only = checkBox({ label: t`Only this one is different`, checked: true });
  return h('section', {},
    h('h2', {}, t`Next paycheck`),
    form({
      button: t`Save paycheck`,
      fields: [
        moneyField({ label: t`Amount`, value: plainMoney(budget.pay.once ?? budget.pay.amount), positive: true }),
        dateField({
          label: t`Payday`, value: nextPayday(budget),
          hint: budget.pay.every === 'halves' && t`The ones after this stay on the 15th and 30th.`,
          min: addDays(today(), 1), max: addDays(following, -1),
          outside: t`Pick a date after today and before ${longDate(following)}`,
        }),
      ],
      extra: [only.node],
      submit: ([amount, date]) => done(
        b => changePaycheck(b, { amount, date, only: only.input.checked }), t`Paycheck saved`),
    }));
}

// Undo puts the whole budget back, because switching clears some amounts.
async function switchTo(change, text) {
  const before = current();
  if (await commit(change)) toast(text, { label: t`Undo`, run: () => commit(() => before) });
}

// What each way of being paid still needs shows once it's picked.
function howPaid(budget) {
  const { varies, amount } = budget.pay;
  const now = varies ? 'varies' : budget.pay.every ?? 'twoWeeks';
  const field = choiceField({ label: t`How you’re paid`, value: now, options: PAY_NAMES });
  const forms = {
    ...Object.fromEntries(PAY_EVERY.map(every => [every, paycheckForm({
      every, button: t`Save`, amount: varies ? '' : plainMoney(amount),
      extra: varies ? [] : [h('p', { className: 'hint' },
        t`What you save from each paycheck and what your categories hold won’t change, so check them after.`)],
      submit: answers => switchTo(b => makeRegular(b, answers),
        varies ? t`Your paychecks will be added by themselves` : t`Paydays changed`),
    })])),
    varies: form({
      button: t`Save`, fields: [],
      extra: [h('p', { className: 'hint' }, t`You add income when you get it.`)],
      async submit() {
        const sure = await ask({
          title: t`Does your income vary?`, yes: t`Yes, it varies`, no: t`Cancel`,
          text: t`Paychecks will stop arriving by themselves. Bills due in the next 30 days will be set aside in full. Amounts you save from each paycheck will be cleared, and what your categories hold will come out once a month.`,
        });
        if (sure) switchTo(b => makeVarying(b, today()), t`Add income when you get it`);
      },
    }),
  };
  delete forms[now];
  return h('section', {}, field.node, pickForm(field.input, forms));
}

function thisPeriod(budget) {
  if (!startedWithMoney(budget)) return null;
  const period = budget.periods.at(-1);
  const first = period.id === 'start';
  return h('section', {},
    h('h2', {}, t`This pay period`),
    form({
      button: t`Save amount`,
      fields: [moneyField({
        label: first ? t`What you started with` : t`Paycheck on ${longDate(period.date)}`,
        value: plainMoney(period.amount),
        hint: first ? t`What you had when you set up the app.` : t`Change this if a different amount arrived.`,
      })],
      submit: ([amount]) => done(b => correctCurrent(b, amount), t`Amount saved`),
    }));
}

// Named in both languages, so it can be found after picking the wrong one.
function languages() {
  const field = choiceField({ label: 'Language / Idioma', value: language, options: LANGUAGES });
  field.input.addEventListener('change', () => {
    if (!setLanguage(field.input.value)) toast(t`That didn’t save, so it was undone. Please try again.`);
  });
  return h('section', {}, field.node);
}

const HIGHEST_RATE = 9999;

function currencies() {
  const now = currencyNow();
  const next = now === 'USD' ? 'COP' : 'USD';
  return h('section', {},
    h('h2', {}, t`Currency`),
    h('p', { className: 'hint' }, now === 'USD' ? t`Your amounts are in US dollars.` : t`Your amounts are in Colombian pesos.`),
    form({
      button: next === 'COP' ? t`Change to Colombian pesos` : t`Change to US dollars`,
      fields: [moneyField({
        label: t`Pesos for 1 US dollar`, currency: 'COP', positive: true, placeholder: '',
        hint: t`Look up today’s rate. To keep the same numbers, enter 1.`,
        check: rate => (rate > HIGHEST_RATE ? t`Enter a rate from 1 to ${plainMoney(HIGHEST_RATE, 'COP')}` : null),
      })],
      async submit([rate]) {
        const sure = await ask({
          title: t`Change currency?`, yes: t`Change it`, no: t`Cancel`,
          text: t`Every amount in the app will change. At this rate, ${money(10000, 'USD')} in dollars is ${money(100 * rate, 'COP')} in pesos.`,
        });
        if (sure) switchTo(b => changeCurrency(b, next, rate), next === 'COP' ? t`Amounts are now in pesos` : t`Amounts are now in dollars`);
      },
    }));
}

const categories = () => h('section', {},
  h('h2', {}, t`Categories`),
  h('p', { className: 'hint' }, t`Add, rename or remove them, or let one hold money.`),
  h('a', { className: 'button', href: '#categories' }, t`Change categories`));

const backup = budget => h('section', {},
  h('h2', {}, t`Backup`),
  h('p', { className: 'hint' }, t`Your budget is only on this device. Save it to a file to keep it safe or to move it to another device. Keep a copy somewhere else too, in case you lose this device. Anyone with the file can read it, so keep it private.`),
  h('p', { className: 'hint' }, budget.backedUp
    ? t`Last saved ${shortDate(budget.backedUp, today())}.` : t`You haven’t saved one yet.`),
  h('button', { type: 'button', className: 'main', onclick: saveBackup }, t`Save a backup`),
  restoreButton());

const startOver = () => h('section', {},
  h('h2', {}, t`Start over`),
  h('p', { className: 'hint' }, t`Erases your budget from this device and goes back to setup.`),
  h('button', {
    type: 'button', className: 'danger',
    async onclick() {
      const sure = await ask({
        title: t`Erase your budget?`, yes: t`Erase it`, no: t`Keep it`,
        text: t`Everything you entered on this device will be gone. Without a backup, you can’t get it back.`,
      });
      if (sure) commit(() => null);
    },
  }, t`Erase my budget`));

export const settingsScreen = budget => h('main', { className: 'settings' },
  h('h1', {}, t`Settings`), updateCard(), categories(),
  ...(budget.pay.varies ? [] : [nextPaycheck(budget)]),
  thisPeriod(budget), howPaid(budget),
  languages(), currencies(), installSection(), backup(budget), startOver());
