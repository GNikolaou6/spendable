// The Savings tab and the screens behind it.

import { addDays, longDate, shortDate, today } from './dates.js';
import {
  matchBank, moveList, moveMoney, nextPayday, saveItem, savingsSummary, undoMove,
} from './engine.js';
import { t } from './language.js';
import { money, plainMoney } from './money.js';
import { leave } from './route.js';
import { commit } from './store.js';
import { choiceField, form, h, moneyField, textField, titleBar, toast } from './ui.js';

const MOVES_SHOWN = 60;

const nameOf = (budget, place) => ({
  safe: t`Safe to spend`, general: t`General savings`, bank: t`Bank`,
}[place] ?? budget.goals.find(g => g.id === place).name);

const describe = (budget, { from, to, account }) => (from === 'bank' || to === 'bank'
  ? t`${budget.accounts.find(a => a.id === account).name} matched to your bank`
  : t`${nameOf(budget, from)} to ${nameOf(budget, to)}`);

// Nothing is saved by itself when income varies.
const notes = (...parts) => parts.filter(Boolean).join('. ');

const each = amount => (amount ? t`${money(amount)} each paycheck` : t`Nothing from paychecks`);

const starts = budget => t`Starts with your paycheck on ${longDate(nextPayday(budget))}.`;

async function save(change, text, undo = null) {
  leave();
  if (await commit(change)) toast(text, undo && { label: t`Undo`, run: () => commit(undo) });
}

// ---------- The tab ----------

const firstTime = budget => h('main', { className: 'savings' },
  h('h1', {}, t`Savings`),
  h('p', { className: 'lead' }, t`Start with one savings account. You can add more, and goals, after.`),
  newAccountForm(budget, t`Start saving`,
    async (change, name) => { if (await commit(change)) toast(t`${name} added`); }));

const row = ({ href, name, note, progress = null, amount }) => {
  const parts = [
    h('span', { className: 'row' }, h('span', {}, name), h('small', {}, note),
      progress !== null && h('progress', { max: 1, value: progress, 'aria-label': t`${name} progress` })),
    h('span', {}, amount)];
  return h('li', {}, href ? h('a', { href }, parts) : h('div', {}, parts));
};

const goalNote = ({ target, progress, perPaycheck }, varies) => notes(
  progress === 1 ? t`Goal reached` : target && t`of ${money(target)}`, !varies && each(perPaycheck));

export function savingsScreen(budget) {
  const { total, perPaycheck, accounts, goals, general, generalPerPaycheck } = savingsSummary(budget);
  if (!accounts.length) return firstTime(budget);
  const { varies } = budget.pay;

  const since = addDays(today(), -MOVES_SHOWN);
  const moves = moveList(budget).filter(m => m.date >= since);
  return h('main', { className: 'savings' },
    h('h1', {}, t`Savings`),
    h('p', { className: 'lead' }, varies ? t`${money(total)} saved`
      : t`${money(total)} saved, ${money(perPaycheck)} from each paycheck`),
    h('div', { className: 'buttons' },
      h('a', { className: 'button main', href: '#goal' }, t`Add goal`),
      h('a', { className: 'button', href: '#move' }, t`Move money`)),
    h('section', {},
      h('h2', {}, t`Goals`),
      h('ul', {},
        goals.map(g => row({
          href: `#goal/${g.id}`, name: g.name, note: goalNote(g, varies), progress: g.progress, amount: money(g.saved),
        })),
        row({
          name: t`General savings`, amount: money(general),
          note: general < 0 ? t`Your goals hold more than you have saved`
            : notes(t`Not for a goal`, !varies && t`${money(generalPerPaycheck)} each paycheck`),
        }))),
    h('section', {},
      h('h2', {}, t`Accounts`),
      h('p', { className: 'hint' }, t`Tap an account to match it to your bank, such as after interest.`),
      h('ul', {}, accounts.map(a => row({
        href: `#account/${a.id}`, name: a.name, note: varies ? '' : each(a.perPaycheck), amount: money(a.balance),
      }))),
      h('a', { className: 'button plain', href: '#account' }, t`Add account`)),
    moves.length > 0 && h('div', { className: 'days' }, h('section', {},
      h('h2', {}, t`Moved lately`),
      h('ul', {}, moves.map(m => row({
        href: `#moved/${m.id}`, name: describe(budget, m), note: shortDate(m.date, today()),
        amount: m.to === 'bank' ? money(-m.amount) : money(m.amount),
      }))))));
}

// ---------- Accounts ----------

const accountName = (value, others) => textField({
  label: t`Account name`, value, placeholder: t`High-yield savings`, missing: t`Enter a name`,
  check: name => others.some(a => a.name.toLowerCase() === name.toLowerCase())
    && t`You already have an account with this name`,
});

function newAccountForm(budget, button, submit) {
  const id = crypto.randomUUID();
  return form({
    button,
    fields: [
      accountName('', savingsSummary(budget).accounts),
      moneyField({ label: t`In this account now`, hint: t`Enter 0 if it’s empty.` }),
      ...(budget.pay.varies ? [] : [moneyField({
        label: t`You save here from each paycheck`, optional: true,
        hint: t`Leave empty for nothing. ${starts(budget)} Your number today stays the same.`,
      })]),
    ],
    submit: ([name, opening, perPaycheck]) => submit(b => saveItem(b, 'accounts',
      { id, name, opening, perPaycheck: perPaycheck ?? 0, removed: false }), name),
  });
}

export function accountScreen(budget, id) {
  const { accounts, perPaycheck, generalPerPaycheck } = savingsSummary(budget);
  if (!id) {
    return h('main', { className: 'entry' },
      titleBar(t`Add account`, leave),
      newAccountForm(budget, t`Save`, (change, name) => save(change, t`${name} added`)));
  }
  const account = accounts.find(a => a.id === id);
  if (!account) return null;

  const others = accounts.filter(a => a !== account);
  const given = perPaycheck - generalPerPaycheck;
  const elsewhere = perPaycheck - account.perPaycheck;
  const tooLow = amount => elsewhere + amount < given
    && t`Your goals take ${money(given)} each paycheck. Lower those first.`;
  const change = values => b =>
    saveItem(b, 'accounts', { ...b.accounts.find(a => a.id === id), ...values });
  const shown = Math.max(0, account.balance);
  const match = crypto.randomUUID();

  return h('main', { className: 'entry' },
    titleBar(t`Change account`, leave),
    form({
      button: t`Save`,
      fields: [
        moneyField({
          label: t`In this account now`, value: plainMoney(shown), big: true,
          hint: t`Copy it from your bank. Any difference, such as interest, goes to General savings. Safe to spend stays the same.`,
        }),
        ...(budget.pay.varies ? [] : [moneyField({
          label: t`You save here from each paycheck`, value: plainMoney(account.perPaycheck),
          hint: starts(budget), check: tooLow,
        })]),
        accountName(account.name, others),
      ],
      submit([balance, ...rest]) {
        const [amount, name] = budget.pay.varies ? [0, ...rest] : rest;
        const next = change({ name, perPaycheck: amount });
        const before = change({ name: account.name, perPaycheck: account.perPaycheck });
        return save(
          b => (balance === shown ? next(b) : matchBank(next(b), { id: match, date: today(), account: id, balance })),
          t`Changes saved`, b => undoMove(before(b), match));
      },
    }),
    others.length ? h('button', {
      type: 'button', className: 'danger',
      onclick(event) {
        const problem = tooLow(0);
        if (problem) {
          toast(problem);
          return;
        }
        event.currentTarget.disabled = true;
        save(change({ removed: true }), t`${account.name} removed. Its ${money(account.balance)} no longer counts`,
          change({ removed: false }));
      },
    }, t`Remove account`) : h('p', { className: 'hint' }, t`This is your only account, so it can’t be removed.`));
}

// ---------- Goals ----------

export function goalScreen(budget, id) {
  const goal = budget.goals.find(g => g.id === id && !g.removed);
  if (id && !goal) return null;
  const { goals, general, generalPerPaycheck, perPaycheck: planned } = savingsSummary(budget);
  const free = generalPerPaycheck + (goal?.perPaycheck ?? 0);
  const spare = Math.max(0, general);
  const newId = crypto.randomUUID();

  const fields = [
    textField({ label: t`Name`, value: goal?.name, placeholder: t`Trip`, missing: t`Enter a name` }),
    moneyField({
      label: t`How much you need`, optional: true, positive: true,
      value: goal?.target ? plainMoney(goal.target) : '', hint: t`Leave empty if there’s no set amount.`,
    }),
  ];
  if (!budget.pay.varies) {
    fields.push(moneyField({
      label: t`From each paycheck`, optional: true, value: goal ? plainMoney(goal.perPaycheck) : '',
      hint: t`${money(Math.max(0, free))} of your ${money(planned)} is free. ${starts(budget)}`,
      check: amount => amount > free && t`Only ${money(Math.max(0, free))} is free each paycheck`,
    }));
  }
  if (!goal) {
    fields.push(moneyField({
      label: t`Already saved for it`, optional: true,
      hint: t`Comes from General savings, which has ${money(general)}.`,
      check: amount => amount > spare && t`General savings has only ${money(spare)}`,
    }));
  }

  return h('main', { className: 'entry' },
    titleBar(goal ? t`Change goal` : t`Add goal`, leave),
    goal && h('p', { className: 'lead' }, t`${money(goals.find(g => g.id === id).saved)} saved so far`),
    form({
      button: t`Save`,
      fields,
      submit([name, target, ...rest]) {
        const [perPaycheck, start] = budget.pay.varies ? [0, ...rest] : rest;
        const values = { name, target, perPaycheck: perPaycheck ?? 0 };
        return save(b => {
          if (!goal) return saveItem(b, 'goals', { id: newId, ...values, start: start ?? 0 });
          return saveItem(b, 'goals', { ...b.goals.find(g => g.id === id), ...values });
        }, goal ? t`Changes saved` : t`${name} added`);
      },
    }),
    goal && h('a', { className: 'button', href: `#move/${id}` }, t`Move money`),
    goal && h('button', {
      type: 'button', className: 'danger',
      onclick(event) {
        event.currentTarget.disabled = true;
        const mark = removed => b => saveItem(b, 'goals', { ...b.goals.find(g => g.id === id), removed });
        save(mark(true), t`${goal.name} removed. Its money is in General savings`, mark(false));
      },
    }, t`Remove goal`));
}

// ---------- Moving money ----------

export function moveScreen(budget, goalId) {
  const { goals, general, accounts } = savingsSummary(budget);
  if (!accounts.length) return null;
  const has = { general, ...Object.fromEntries(goals.map(g => [g.id, g.saved])) };
  const places = ['safe', 'general', ...goals.map(g => g.id)].map(p => [p, nameOf(budget, p)]);
  const id = crypto.randomUUID();
  const fromField = choiceField({ label: t`From`, value: 'safe', options: places });
  const toField = choiceField({ label: t`To`, value: goalId in has ? goalId : 'general', options: places });
  const accountField = choiceField({
    label: t`Savings account`, value: accounts[0].id, options: accounts.map(a => [a.id, a.name]),
  });
  // Moving between goals doesn't change what's in any account.
  const showAccount = () => {
    accountField.node.hidden = accounts.length < 2
      || (fromField.input.value !== 'safe' && toField.input.value !== 'safe');
  };
  fromField.input.addEventListener('change', showAccount);
  toField.input.addEventListener('change', showAccount);
  showAccount();

  return h('main', { className: 'entry' },
    titleBar(t`Move money`, leave),
    form({
      button: t`Move it`,
      fields: [
        moneyField({ label: t`Amount`, positive: true, big: true }),
        fromField, toField, accountField,
      ],
      extra: [h('p', { className: 'hint' },
        t`Paying for something with savings? Move the money to Safe to spend, then add the expense.`)],
      submit([amount, from, to, account]) {
        if (from === to) {
          toast(t`Pick two different places`);
          return null;
        }
        if (from !== 'safe' && amount > has[from]) {
          toast(t`${nameOf(budget, from)} has only ${money(Math.max(0, has[from]))}`);
          return null;
        }
        const { name, balance } = accounts.find(a => a.id === account);
        if (to === 'safe' && amount > balance) {
          toast(t`${name} has only ${money(Math.max(0, balance))}`);
          return null;
        }
        return save(b => moveMoney(b, { id, date: today(), amount, from, to, account }),
          t`${money(amount)} moved to ${nameOf(budget, to)}`, b => undoMove(b, id));
      },
    }));
}

// Money that was already moved.
export function movedScreen(budget, id) {
  const move = moveList(budget).find(m => m.id === id);
  if (!move) return null;
  return h('main', { className: 'entry' },
    titleBar(money(move.to === 'bank' ? -move.amount : move.amount), leave),
    h('p', { className: 'lead' }, t`${describe(budget, move)} on ${longDate(move.date)}.`),
    h('button', {
      type: 'button', className: 'danger',
      onclick(event) {
        event.currentTarget.disabled = true;
        const parts = budget.moves.filter(m => m.move === id);
        save(b => undoMove(b, id), t`Taken back`,
          b => parts.reduce((all, part) => saveItem(all, 'moves', part), b));
      },
    }, t`Take this back`));
}
