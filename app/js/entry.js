// Adding or changing one expense, or one amount of extra money.

import { longDate, today } from './dates.js';
import { removeItem, saveItem, summary } from './engine.js';
import { money, plainMoney } from './money.js';
import { leave } from './route.js';
import { commit, current } from './store.js';
import { dateField, h, moneyField, titleBar, toast } from './ui.js';

const put = (list, item) => commit(b => saveItem(b, list, item));
const drop = (list, item) => commit(b => removeItem(b, list, item.id));

async function add(list, item, text) {
  leave();
  if (await put(list, item)) toast(text, { label: 'Undo', run: () => drop(list, item) });
}

async function change(list, item) {
  leave();
  if (await put(list, item)) toast('Changes saved');
}

async function remove(list, item) {
  leave();
  if (await drop(list, item)) {
    toast(`${money(item.amount)} deleted`, { label: 'Undo', run: () => put(list, item) });
  }
}

const amountField = item => moneyField({
  label: 'Amount', value: item ? plainMoney(item.amount) : '', positive: true, big: true,
});

const dayField = (budget, item) => {
  const start = budget.periods[0].date;
  return dateField({
    label: 'Date', value: item?.date ?? today(), min: start, max: today(),
    outside: start === today() ? 'You started today, so pick today'
      : `Pick a date from ${longDate(start)} to today`,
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
      fields[0].node, middle?.(once), fields[1].node,
      (item || !middle) && h('button', { type: 'submit', className: 'main' }, 'Save')),
    item && h('button', {
      type: 'button', className: 'danger', onclick: once(() => { remove(list, item); }),
    }, 'Delete'));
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
      toast('Tap a category to save it');
      return false;
    }
    const [amount, date] = values;
    const next = { id: item?.id ?? crypto.randomUUID(), date, amount, category };
    const { name } = categories.find(c => c.id === category);
    if (item) change('purchases', next);
    else {
      // Held money can cover the expense without moving safe to spend, so say what's left.
      const left = leftIn(saveItem(current(), 'purchases', next), category);
      add('purchases', next, `${money(amount)} added to ${name}${left === null ? '' : `. ${money(left)} left`}`);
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
    }, c.name, left.has(c.id) && h('small', {}, `${money(left.get(c.id))} left`)));
    return h('fieldset', {},
      h('legend', {}, item ? 'Category' : 'Tap a category to save'),
      h('div', { className: 'choices' }, buttons));
  };

  return layout({ title: item ? 'Change expense' : 'Add expense', fields, middle, list: 'purchases', item, save });
}

export function extraScreen(budget, id) {
  const item = budget.extras.find(e => e.id === id);
  const fields = [amountField(item), dayField(budget, item)];
  const save = () => {
    const values = readAll(fields);
    if (!values) return false;
    const [amount, date] = values;
    const next = { id: item?.id ?? crypto.randomUUID(), date, amount };
    if (item) change('extras', next);
    else add('extras', next, `${money(amount)} added to safe to spend`);
    return true;
  };
  return layout({ title: item ? 'Change extra money' : 'Add extra money', fields, list: 'extras', item, save });
}
