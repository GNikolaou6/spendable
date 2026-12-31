// Adding or changing one expense, or one amount of extra money. When income varies, extra
// money is called income, and some of it can go to savings.

import { longDate, today } from './dates.js';
import { categoryName } from './defaults.js';
import { moveMoney, removeItem, saveItem, savingsSummary, summary, undoMove } from './engine.js';
import { t } from './language.js';
import { money, plainMoney } from './money.js';
import { leave } from './route.js';
import { commit, current } from './store.js';
import { choiceField, dateField, h, moneyField, titleBar, toast } from './ui.js';

const put = (list, item) => commit(b => saveItem(b, list, item));
// Money moved to savings along with an income has the same id, and goes with it.
const drop = (list, item) => commit(b => undoMove(removeItem(b, list, item.id), item.id));
const movedWith = item => current().moves.filter(m => m.move === item.id);

async function add(list, item, text, saving = null) {
  leave();
  const change = b => {
    const next = saveItem(b, list, item);
    return saving ? moveMoney(next, { id: item.id, date: item.date, from: 'safe', ...saving }) : next;
  };
  if (await commit(change)) toast(text, { label: t`Undo`, run: () => drop(list, item) });
}

async function change(list, item) {
  leave();
  if (await put(list, item)) toast(t`Changes saved`);
}

async function remove(list, item) {
  const moves = movedWith(item);
  leave();
  if (await drop(list, item)) {
    toast(moves.length ? t`${money(item.amount)} deleted. The ${money(moves[0].amount)} it put in savings was taken back`
      : t`${money(item.amount)} deleted`, {
      label: t`Undo`,
      run: () => commit(b => moves.reduce((all, m) => saveItem(all, 'moves', m), saveItem(b, list, item))),
    });
  }
}

const amountField = item => moneyField({
  label: t`Amount`, value: item ? plainMoney(item.amount) : '', positive: true, big: true,
});

const dayField = (budget, item) => {
  const start = budget.periods[0].date;
  return dateField({
    label: t`Date`, value: item?.date ?? today(), min: start, max: today(),
    outside: start === today() ? t`You started today, so pick today`
      : t`Pick a date from ${longDate(start)} to today`,
  });
};

// Reads the fields and moves to the first one that needs fixing.
function readAll(fields) {
  const values = fields.map(f => f.read());
  const wrong = values.indexOf(undefined);
  if (wrong < 0) return values;
  fields[wrong].input.focus();
  return null;
}

function layout({ title, fields, middle, list, item, save }) {
  let done = false;
  // Only the first tap counts.
  const once = action => () => {
    if (!done && action() !== false) done = true;
  };
  return h('main', { className: 'entry' },
    titleBar(title, leave),
    h('form', { noValidate: true, onsubmit: event => { event.preventDefault(); once(save)(); } },
      fields[0].node, middle?.(once), fields.slice(1).map(f => f.node),
      (item || !middle) && h('button', { type: 'submit', className: 'main' }, t`Save`)),
    item && h('button', {
      type: 'button', className: 'danger', onclick: once(() => { remove(list, item); }),
    }, t`Delete`));
}

// What's left in a category that holds money, or null.
const leftIn = (budget, category) =>
  summary(budget, today()).held.find(x => x.category === category)?.left ?? null;

export function expenseScreen(budget, id) {
  const item = budget.purchases.find(p => p.id === id);
  const fields = [amountField(item), dayField(budget, item)];
  const categories = budget.categories.filter(c => !c.removed || c.id === item?.category);
  let category = item?.category;

  const save = () => {
    const values = readAll(fields);
    if (!values) return false;
    if (!category) {
      toast(t`Tap a category to save it`);
      return false;
    }
    const [amount, date] = values;
    const next = { id: item?.id ?? crypto.randomUUID(), date, amount, category };
    const name = categoryName(categories.find(c => c.id === category));
    if (item) change('purchases', next);
    else {
      // Held money can cover the expense without moving safe to spend, so say what's left.
      const left = leftIn(saveItem(current(), 'purchases', next), category);
      add('purchases', next, left === null ? t`${money(amount)} added to ${name}`
        : t`${money(amount)} added to ${name}. ${money(left)} left`);
    }
    return true;
  };

  // A new expense is saved by tapping its category. When changing one, the category is
  // only picked, because something else may need changing too.
  const middle = once => {
    const { held } = summary(budget, today());
    const left = new Map(held.map(x => [x.category, x.left]));
    const buttons = categories.map(c => h('button', {
      type: 'button',
      ...(item && { 'aria-pressed': String(c.id === category) }),
      onclick() {
        if (!item) {
          once(() => {
            category = c.id;
            const saved = save();
            if (!saved) category = undefined;
            return saved;
          })();
          return;
        }
        category = c.id;
        buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(categories[i] === c)));
      },
    }, categoryName(c), left.has(c.id) && h('small', {}, t`${money(left.get(c.id))} left`)));
    return h('fieldset', {},
      h('legend', {}, item ? t`Category` : t`Tap a category to save`),
      h('div', { className: 'choices' }, buttons));
  };

  return layout({ title: item ? t`Change expense` : t`Add expense`, fields, middle, list: 'purchases', item, save });
}

// How much of a new income to save, and where.
function savingFields(budget) {
  const { accounts, goals } = savingsSummary(budget);
  if (!accounts.length) return [];
  const pick = (label, options) => {
    const field = choiceField({ label, value: options[0][0], options });
    field.node.hidden = options.length < 2;
    return field;
  };
  return [
    moneyField({ label: t`Put in savings`, optional: true, hint: t`Leave empty to keep it all to spend.` }),
    pick(t`Save it for`, [['general', t`General savings`], ...goals.map(g => [g.id, g.name])]),
    pick(t`Savings account`, accounts.map(a => [a.id, a.name])),
  ];
}

export function extraScreen(budget, id) {
  const item = budget.extras.find(e => e.id === id);
  const { varies } = budget.pay;
  const title = varies ? (item ? t`Change income` : t`Add income`)
    : (item ? t`Change extra money` : t`Add extra money`);
  const fields = [amountField(item), dayField(budget, item), ...(varies && !item ? savingFields(budget) : [])];
  const save = () => {
    const values = readAll(fields);
    if (!values) return false;
    const [amount, date, saved, to, account] = values;
    if (saved > amount) {
      toast(t`You can save up to ${money(amount)} of it`);
      return false;
    }
    const next = { id: item?.id ?? crypto.randomUUID(), date, amount };
    if (item) change('extras', next);
    else if (saved) {
      add('extras', next, t`${money(amount - saved)} added to safe to spend, ${money(saved)} to savings`,
        { amount: saved, to, account });
    } else add('extras', next, t`${money(amount)} added to safe to spend`);
    return true;
  };
  return layout({ title, fields, list: 'extras', item, save });
}
