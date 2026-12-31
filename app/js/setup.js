// The first screen: just enough to show a first number.

import { addDays, addMonths, longDate, today } from './dates.js';
import { defaultCategories } from './defaults.js';
import { nextHalf, PAY_EVERY, startBudget } from './engine.js';
import { restoreButton } from './files.js';
import { capital, language, LANGUAGES, setLanguage, t } from './language.js';
import { CURRENCIES, useCurrency } from './money.js';
import { installFirst } from './offline.js';
import { commit } from './store.js';
import { choiceField, dateField, form, h, moneyField, toast } from './ui.js';

function begin(answers) {
  const start = startBudget({
    today: today(), ...answers,
    categories: defaultCategories(),
  });
  // Another window may have finished setup first. Its budget wins.
  location.hash = '#home';
  return commit(budget => budget ?? start);
}

const onHandField = label => moneyField({
  label,
  hint: t`Money in your bank now, minus what you owe on your cards. Include money for bills you still have to pay, but leave out savings.`,
});

export const PAY_NAMES = [
  ['twoWeeks', t`Every two weeks`], ['halves', t`On the 15th and 30th`], ['month', t`Once a month`],
  ['varies', t`It varies`],
];

function paydayField(every) {
  const label = t`Your next payday`;
  const hint = t`If you were paid today, pick the one after.`;
  if (every === 'halves') {
    // Two to pick from, because the next one may have been paid early.
    const first = nextHalf(today());
    return choiceField({
      label, hint, value: first, options: [first, nextHalf(first)].map(date => [date, capital(longDate(date))]),
    });
  }
  return dateField({
    label, hint, min: addDays(today(), 1),
    ...(every === 'month'
      ? { max: addMonths(today(), 1), outside: t`Pick a date in the next month, starting tomorrow` }
      : { max: addDays(today(), 14), outside: t`Pick a date in the next two weeks, starting tomorrow` }),
  });
}

// Asks for a paycheck and its next payday, here and in Settings. `submit` gets those and
// then the values of the `more` fields.
export const paycheckForm = ({ every, button, amount = '', more = [], extra, submit }) => form({
  button, extra,
  fields: [moneyField({
    label: t`Your usual paycheck`, positive: true, value: amount,
    hint: t`What reaches your bank each payday, after taxes and deductions.`,
  }), paydayField(every), ...more],
  submit([paycheck, payday, ...rest]) {
    // The form may have been left open past midnight.
    if (payday > today()) return submit({ every, amount: paycheck, payday }, ...rest);
    return toast(t`That payday is here already. Pick the one after.`);
  },
});

// Shows only the form for the chosen way of being paid.
export function pickForm(input, forms) {
  const show = () => {
    for (const [id, node] of Object.entries(forms)) node.hidden = id !== input.value;
  };
  input.addEventListener('change', show);
  show();
  return Object.values(forms);
}

// The very first screen. Each language is named in itself.
export const languageScreen = picked => h('main', { className: 'setup' },
  h('h1', {}, 'Choose your language'),
  h('p', { className: 'lead', lang: 'es' }, 'Elige tu idioma'),
  LANGUAGES.map(([id, name]) => h('button', {
    type: 'button', className: 'main', lang: id,
    onclick() {
      // Another language loads the page again, unless this browser doesn't keep the choice.
      if (!setLanguage(id) || id === language) picked();
    },
  }, name)));

export function setupScreen(currency = 'USD', way = 'twoWeeks') {
  useCurrency(currency);
  const amounts = choiceField({
    label: t`Currency`, value: currency,
    options: Object.entries(CURRENCIES).map(([id, { name }]) => [id, name]),
  });
  // Amounts are typed differently, so the fields start over.
  amounts.input.addEventListener('change', () => {
    const again = setupScreen(amounts.input.value, how.input.value);
    screen.replaceWith(again);
    again.querySelector('select').focus();
  });
  const [other, otherName] = LANGUAGES.find(([id]) => id !== language);
  const how = choiceField({ label: t`How you’re paid`, value: way, options: PAY_NAMES });
  const forms = pickForm(how.input, {
    ...Object.fromEntries(PAY_EVERY.map(every => [every, paycheckForm({
      every, button: t`Show my number`, more: [onHandField(t`What you have until then`)],
      submit: ({ amount: payAmount, payday }, onHand) => begin({ currency, onHand, payAmount, payday, every }),
    })])),
    varies: form({
      button: t`Show my number`,
      fields: [onHandField(t`What you have now`)],
      extra: [h('p', { className: 'hint' },
        t`You’ll add income when you get it. Your number will leave room for the next 30 days of bills.`)],
      submit: ([onHand]) => begin({ currency, onHand }),
    }),
  });

  const screen = h('main', { className: 'setup' },
    h('header', {}, h('h1', {}, t`Let’s find your number`),
      h('button', { type: 'button', className: 'plain', lang: other, onclick: () => setLanguage(other) }, otherName)),
    h('p', { className: 'lead' }, t`A few answers show what’s safe to spend.`),
    installFirst(),
    amounts.node, how.node, forms,
    h('p', { className: 'hint center' }, t`Everything stays on this device.`),
    h('div', { className: 'center' }, h('p', { className: 'hint' }, t`Already use Spendable somewhere else?`),
      restoreButton('plain')));
  return screen;
}
