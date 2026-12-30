// The first screen: just enough to show a first number.

import { addDays, today } from './dates.js';
import { PAY_EVERY, startBudget } from './engine.js';
import { restoreButton } from './files.js';
import { installFirst } from './offline.js';
import { commit } from './store.js';
import { dateField, form, h, moneyField, toast } from './ui.js';

const CATEGORIES = ['Eating out', 'Transport', 'Shopping', 'Health', 'Fun', 'Other'];

export function setupScreen() {
  const day = today();
  return h('main', { className: 'setup' },
    h('h1', {}, 'Let’s find your number'),
    h('p', { className: 'lead' }, 'Three answers show what’s safe to spend until payday.'),
    installFirst(),
    form({
      button: 'Show my number',
      fields: [
        moneyField({
          label: 'Your usual paycheck', positive: true,
          hint: 'What reaches your bank every two weeks, after taxes and deductions.',
        }),
        dateField({
          label: 'Your next payday',
          hint: 'If you were paid today, pick the one after.',
          min: addDays(day, 1), max: addDays(day, PAY_EVERY),
          outside: 'Pick a date in the next two weeks, starting tomorrow',
        }),
        moneyField({
          label: 'What you have until then',
          hint: 'Money in your bank now, minus what you owe on your cards. Include money for bills you still have to pay, but leave out savings.',
        }),
      ],
      submit([payAmount, payday, onHand]) {
        // The form may have been left open past midnight.
        if (payday <= today()) {
          toast('That payday is here already. Pick the one after.');
          return null;
        }
        const start = startBudget({
          today: today(), onHand, payAmount, payday,
          categories: CATEGORIES.map(name => ({
            id: name.toLowerCase().replaceAll(' ', '-'), name, hold: 0, keep: false,
          })),
        });
        // Another window may have finished setup first. Its budget wins.
        location.hash = '#home';
        return commit(budget => budget ?? start);
      },
    }),
    h('p', { className: 'hint center' }, 'Everything stays on this device.'),
    h('div', { className: 'center' }, h('p', { className: 'hint' }, 'Already use Spendable somewhere else?'),
      restoreButton('plain')));
}
