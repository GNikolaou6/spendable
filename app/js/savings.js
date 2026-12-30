// The Savings tab and the screens behind it.

import { addDays, longDate, shortDate, today } from './dates.js';
import {
  matchBank, moveList, moveMoney, nextPayday, saveItem, savingsSummary, undoMove,
} from './engine.js';
import { money, plainMoney } from './money.js';
import { leave } from './route.js';
import { commit } from './store.js';
import { choiceField, form, h, moneyField, textField, titleBar, toast } from './ui.js';

const MOVES_SHOWN = 60;

const nameOf = (budget, place) => ({
  safe: 'Safe to spend', general: 'General savings', bank: 'Bank',
}[place] ?? budget.goals.find(g => g.id === place).name);

const describe = (budget, { from, to }) => (from === 'bank' || to === 'bank' ? 'Matched to your bank'
  : `${nameOf(budget, from)} to ${nameOf(budget, to)}`);

const starts = budget => `Starts with your paycheck on ${longDate(nextPayday(budget))}.`;

async function save(change, text, undo = null) {
  leave();
  if (await commit(change)) toast(text, undo && { label: 'Undo', run: () => commit(undo) });
}

// ---------- The tab ----------

const firstTime = budget => h('main', { className: 'savings' },
  h('h1', {}, 'Savings'),
  h('p', { className: 'lead' }, 'Two answers to start. You can add goals after.'),
  form({
    button: 'Start saving',
    fields: [
      moneyField({ label: 'In your savings account now', hint: 'Enter 0 if you’re starting fresh.' }),
      moneyField({
        label: 'You save from each paycheck', positive: true,
        hint: `${starts(budget)} Your number today stays the same.`,
      }),
    ],
    submit: async ([opening, perPaycheck]) => {
      if (await commit(b => ({ ...b, savings: { opening, perPaycheck } }))) toast('Savings set up');
    },
  }));

const row = ({ href, name, note, progress = null, amount }) => {
  const parts = [
    h('span', { className: 'row' }, h('span', {}, name), h('small', {}, note),
      progress !== null && h('progress', { max: 1, value: progress, 'aria-label': `${name} progress` })),
    h('span', {}, amount)];
  return h('li', {}, href ? h('a', { href }, parts) : h('div', {}, parts));
};

function goalNote({ target, progress, perPaycheck }) {
  const each = perPaycheck ? `${money(perPaycheck)} each paycheck` : 'Nothing from paychecks';
  if (progress === 1) return `Goal reached. ${each}`;
  return target ? `of ${money(target)}. ${each}` : each;
}

export function savingsScreen(budget) {
  const { opening, perPaycheck } = budget.savings;
  if (!opening && !perPaycheck && !budget.goals.length && !budget.moves.length) return firstTime(budget);

  const { total, goals, general, generalPerPaycheck } = savingsSummary(budget);
  const since = addDays(today(), -MOVES_SHOWN);
  const moves = moveList(budget).filter(m => m.date >= since);
  return h('main', { className: 'savings' },
    h('h1', {}, 'Savings'),
    h('p', { className: 'lead' }, `${money(total)} saved, ${money(perPaycheck)} from each paycheck`),
    h('div', { className: 'buttons' },
      h('a', { className: 'button main', href: '#goal' }, 'Add goal'),
      h('a', { className: 'button', href: '#move' }, 'Move money')),
    h('ul', {},
      goals.map(g => row({
        href: `#goal/${g.id}`, name: g.name, note: goalNote(g), progress: g.progress, amount: money(g.saved),
      })),
      row({
        name: 'General savings', amount: money(general),
        note: general < 0 ? 'Your goals hold more than you have saved'
          : `Not for a goal. ${money(generalPerPaycheck)} each paycheck`,
      })),
    h('div', {},
      h('a', { className: 'button plain', href: '#plan' }, 'Change the amount per paycheck'),
      h('a', { className: 'button plain', href: '#bank' }, 'Match your bank')),
    moves.length > 0 && h('div', { className: 'days' }, h('section', {},
      h('h2', {}, 'Moved lately'),
      h('ul', {}, moves.map(m => row({
        href: `#moved/${m.id}`, name: describe(budget, m), note: shortDate(m.date, today()),
        amount: m.to === 'bank' ? money(-m.amount) : money(m.amount),
      }))))));
}

// ---------- The plan and the bank ----------

export function planScreen(budget) {
  const { perPaycheck } = budget.savings;
  const given = perPaycheck - savingsSummary(budget).generalPerPaycheck;
  return h('main', { className: 'entry' },
    titleBar('Savings per paycheck', leave),
    form({
      button: 'Save',
      fields: [moneyField({
        label: 'You save from each paycheck', value: plainMoney(perPaycheck), big: true, hint: starts(budget),
        check: amount => amount < given && `Your goals take ${money(given)} each paycheck. Lower those first.`,
      })],
      submit: ([amount]) => save(
        b => ({ ...b, savings: { ...b.savings, perPaycheck: amount } }), 'Savings plan saved'),
    }));
}

export function bankScreen(budget) {
  const id = crypto.randomUUID();
  return h('main', { className: 'entry' },
    titleBar('Match your bank', leave),
    form({
      button: 'Save',
      fields: [moneyField({
        label: 'In your savings account now', value: plainMoney(Math.max(0, savingsSummary(budget).total)), big: true,
        hint: 'Any difference, such as interest, goes to General savings. Safe to spend stays the same.',
      })],
      submit: ([total]) => save(
        b => matchBank(b, { id, date: today(), total }), 'Savings match your bank', b => undoMove(b, id)),
    }));
}

// ---------- Goals ----------

export function goalScreen(budget, id) {
  const goal = budget.goals.find(g => g.id === id && !g.removed);
  if (id && !goal) return null;
  const { goals, general, generalPerPaycheck } = savingsSummary(budget);
  const free = generalPerPaycheck + (goal?.perPaycheck ?? 0);
  const spare = Math.max(0, general);
  const newId = crypto.randomUUID();

  const fields = [
    textField({ label: 'Name', value: goal?.name, placeholder: 'Trip', missing: 'Enter a name' }),
    moneyField({
      label: 'How much you need', optional: true, positive: true,
      value: goal?.target ? plainMoney(goal.target) : '', hint: 'Leave empty if there’s no set amount.',
    }),
    moneyField({
      label: 'From each paycheck', optional: true, value: goal ? plainMoney(goal.perPaycheck) : '',
      hint: `${money(Math.max(0, free))} of your ${money(budget.savings.perPaycheck)} is free. ${starts(budget)}`,
      check: amount => amount > free && `Only ${money(Math.max(0, free))} is free each paycheck`,
    }),
  ];
  if (!goal) {
    fields.push(moneyField({
      label: 'Already saved for it', optional: true,
      hint: `Comes from General savings, which has ${money(general)}.`,
      check: amount => amount > spare && `General savings has only ${money(spare)}`,
    }));
  }

  return h('main', { className: 'entry' },
    titleBar(goal ? 'Change goal' : 'Add goal', leave),
    goal && h('p', { className: 'lead' }, `${money(goals.find(g => g.id === id).saved)} saved so far`),
    form({
      button: 'Save',
      fields,
      submit([name, target, perPaycheck, start]) {
        const values = { name, target, perPaycheck: perPaycheck ?? 0 };
        return save(b => {
          if (!goal) return saveItem(b, 'goals', { id: newId, ...values, start: start ?? 0 });
          return saveItem(b, 'goals', { ...b.goals.find(g => g.id === id), ...values });
        }, goal ? 'Changes saved' : `${name} added`);
      },
    }),
    goal && h('a', { className: 'button', href: `#move/${id}` }, 'Move money'),
    goal && h('button', {
      type: 'button', className: 'danger',
      onclick(event) {
        event.currentTarget.disabled = true;
        const mark = removed => b => saveItem(b, 'goals', { ...b.goals.find(g => g.id === id), removed });
        save(mark(true), `${goal.name} removed. Its money is in General savings`, mark(false));
      },
    }, 'Remove goal'));
}

// ---------- Moving money ----------

export function moveScreen(budget, goalId) {
  const { goals, general } = savingsSummary(budget);
  const has = { general, ...Object.fromEntries(goals.map(g => [g.id, g.saved])) };
  const places = ['safe', 'general', ...goals.map(g => g.id)].map(p => [p, nameOf(budget, p)]);
  const id = crypto.randomUUID();
  return h('main', { className: 'entry' },
    titleBar('Move money', leave),
    form({
      button: 'Move it',
      fields: [
        moneyField({ label: 'Amount', positive: true, big: true }),
        choiceField({ label: 'From', value: 'safe', options: places }),
        choiceField({ label: 'To', value: goalId in has ? goalId : 'general', options: places }),
      ],
      extra: [h('p', { className: 'hint' },
        'Paying for something with savings? Move the money to Safe to spend, then add the expense.')],
      submit([amount, from, to]) {
        if (from === to) {
          toast('Pick two different places');
          return null;
        }
        if (from !== 'safe' && amount > has[from]) {
          toast(`${nameOf(budget, from)} has only ${money(Math.max(0, has[from]))}`);
          return null;
        }
        return save(b => moveMoney(b, { id, date: today(), amount, from, to }),
          `${money(amount)} moved to ${nameOf(budget, to)}`, b => undoMove(b, id));
      },
    }));
}

// Money that was already moved.
export function movedScreen(budget, id) {
  const move = moveList(budget).find(m => m.id === id);
  if (!move) return null;
  return h('main', { className: 'entry' },
    titleBar(money(move.to === 'bank' ? -move.amount : move.amount), leave),
    h('p', { className: 'lead' }, `${describe(budget, move)} on ${longDate(move.date)}.`),
    h('button', {
      type: 'button', className: 'danger',
      onclick(event) {
        event.currentTarget.disabled = true;
        const parts = budget.moves.filter(m => m.move === id);
        save(b => undoMove(b, id), 'Taken back',
          b => parts.reduce((all, part) => saveItem(all, 'moves', part), b));
      },
    }, 'Take this back'));
}
