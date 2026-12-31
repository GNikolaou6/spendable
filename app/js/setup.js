// The first screen: just enough to show a first number.

import { addDays, today } from './dates.js';
import { PAY_EVERY, startBudget } from './engine.js';
import { restoreButton } from './files.js';
import { installFirst } from './offline.js';
import { commit } from './store.js';
import { choiceField, dateField, form, h, moneyField, toast } from './ui.js';

const CATEGORIES = ['Eating out', 'Transport', 'Shopping', 'Health', 'Fun', 'Other'];

function begin(answers) {
  const start = startBudget({
    today: today(), ...answers,
    categories: CATEGORIES.map(name => ({
      id: name.toLowerCase().replaceAll(' ', '-'), name, hold: 0, keep: false,
    })),
  });
  // Another window may have finished setup first. Its budget wins.
  location.hash = '#home';
  return commit(budget => budget ?? start);
}

const onHandField = label => moneyField({
  label,
  hint: 'Money in your bank now, minus what you owe on your cards. Include money for bills you still have to pay, but leave out savings.',
});

// Also used in Settings, to go back to regular paychecks.
export const paycheckFields = () => [
  moneyField({
    label: 'Your usual paycheck', positive: true,
    hint: 'What reaches your bank every two weeks, after taxes and deductions.',
  }),
  dateField({
    label: 'Your next payday',
    hint: 'If you were paid today, pick the one after.',
    min: addDays(today(), 1), max: addDays(today(), PAY_EVERY),
    outside: 'Pick a date in the next two weeks, starting tomorrow',
  }),
];

// The form may have been left open past midnight.
export function arrived(payday) {
  if (payday > today()) return false;
  toast('That payday is here already. Pick the one after.');
  return true;
}

export function setupScreen() {
  const how = choiceField({
    label: 'How you’re paid', value: 'regular',
    options: [['regular', 'Every two weeks'], ['varies', 'It varies']],
  });
  const forms = {
    regular: form({
      button: 'Show my number',
      fields: [...paycheckFields(), onHandField('What you have until then')],
      submit: ([payAmount, payday, onHand]) =>
        (arrived(payday) ? null : begin({ onHand, payAmount, payday })),
    }),
    varies: form({
      button: 'Show my number',
      fields: [onHandField('What you have now')],
      extra: [h('p', { className: 'hint' },
        'You’ll add income when you get it. Your number will leave room for the next 30 days of bills.')],
      submit: ([onHand]) => begin({ onHand }),
    }),
  };
  const show = () => {
    for (const [id, node] of Object.entries(forms)) node.hidden = id !== how.input.value;
  };
  how.input.addEventListener('change', show);
  show();

  return h('main', { className: 'setup' },
    h('h1', {}, 'Let’s find your number'),
    h('p', { className: 'lead' }, 'A few answers show what’s safe to spend.'),
    installFirst(),
    how.node, forms.regular, forms.varies,
    h('p', { className: 'hint center' }, 'Everything stays on this device.'),
    h('div', { className: 'center' }, h('p', { className: 'hint' }, 'Already use Spendable somewhere else?'),
      restoreButton('plain')));
}
