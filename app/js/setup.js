// The first screen: just enough to show a first number.

import { addDays, today } from './dates.js';
import { defaultCategories } from './defaults.js';
import { PAY_EVERY, startBudget } from './engine.js';
import { restoreButton } from './files.js';
import { language, LANGUAGES, setLanguage, t } from './language.js';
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

// Also used in Settings, to go back to regular paychecks.
export const paycheckFields = () => [
  moneyField({
    label: t`Your usual paycheck`, positive: true,
    hint: t`What reaches your bank every two weeks, after taxes and deductions.`,
  }),
  dateField({
    label: t`Your next payday`,
    hint: t`If you were paid today, pick the one after.`,
    min: addDays(today(), 1), max: addDays(today(), PAY_EVERY),
    outside: t`Pick a date in the next two weeks, starting tomorrow`,
  }),
];

// The form may have been left open past midnight.
export function arrived(payday) {
  if (payday > today()) return false;
  toast(t`That payday is here already. Pick the one after.`);
  return true;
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

export function setupScreen(currency = 'USD') {
  useCurrency(currency);
  const amounts = choiceField({
    label: t`Currency`, value: currency,
    options: Object.entries(CURRENCIES).map(([id, { name }]) => [id, name]),
  });
  // Amounts are typed differently, so the fields start over.
  amounts.input.addEventListener('change', () => {
    const again = setupScreen(amounts.input.value);
    screen.replaceWith(again);
    again.querySelector('select').focus();
  });
  const [other, otherName] = LANGUAGES.find(([id]) => id !== language);
  const how = choiceField({
    label: t`How you’re paid`, value: 'regular',
    options: [['regular', t`Every two weeks`], ['varies', t`It varies`]],
  });
  const forms = {
    regular: form({
      button: t`Show my number`,
      fields: [...paycheckFields(), onHandField(t`What you have until then`)],
      submit: ([payAmount, payday, onHand]) =>
        (arrived(payday) ? null : begin({ currency, onHand, payAmount, payday })),
    }),
    varies: form({
      button: t`Show my number`,
      fields: [onHandField(t`What you have now`)],
      extra: [h('p', { className: 'hint' },
        t`You’ll add income when you get it. Your number will leave room for the next 30 days of bills.`)],
      submit: ([onHand]) => begin({ currency, onHand }),
    }),
  };
  const show = () => {
    for (const [id, node] of Object.entries(forms)) node.hidden = id !== how.input.value;
  };
  how.input.addEventListener('change', show);
  show();

  const screen = h('main', { className: 'setup' },
    h('header', {}, h('h1', {}, t`Let’s find your number`),
      h('button', { type: 'button', className: 'plain', lang: other, onclick: () => setLanguage(other) }, otherName)),
    h('p', { className: 'lead' }, t`A few answers show what’s safe to spend.`),
    installFirst(),
    amounts.node, how.node, forms.regular, forms.varies,
    h('p', { className: 'hint center' }, t`Everything stays on this device.`),
    h('div', { className: 'center' }, h('p', { className: 'hint' }, t`Already use Spendable somewhere else?`),
      restoreButton('plain')));
  return screen;
}
