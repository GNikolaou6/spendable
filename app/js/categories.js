// The list of categories, opened from Settings, and the screen to add or change one.

import { today } from './dates.js';
import { saveItem, summary } from './engine.js';
import { money, plainMoney } from './money.js';
import { leave } from './route.js';
import { commit } from './store.js';
import { checkBox, form, h, moneyField, textField, titleBar, toast } from './ui.js';

const active = budget => budget.categories.filter(c => !c.removed);

function note(held) {
  if (!held) return 'Doesn’t hold money';
  return held.kept ? `${money(held.left)} left, with ${money(held.kept)} kept from before`
    : `${money(held.left)} left of ${money(held.hold)}`;
}

// When income varies, a pay period is a calendar month.
const words = budget => (budget.pay.varies
  ? { each: 'each month', payday: 'on the 1st', every: 'on the 1st of every month' }
  : { each: 'from each paycheck', payday: 'on payday', every: 'on every payday' });

export function categoriesScreen(budget) {
  const { each } = words(budget);
  const { held, holding } = summary(budget, today());
  return h('main', { className: 'categories' },
    h('h1', {}, 'Categories'),
    h('p', { className: 'lead' }, holding ? `${money(holding)} held ${each}`
      : `A category can hold money ${each}, such as $80 for Health.`),
    h('a', { className: 'button main', href: '#category' }, 'Add category'),
    h('ul', {}, active(budget).map(c => {
      const own = held.find(x => x.category === c.id);
      return h('li', {}, h('a', { href: `#category/${c.id}` },
        h('span', { className: 'row' }, h('span', {}, c.name), h('small', {}, note(own))),
        own && h('span', {}, money(own.hold))));
    })));
}

export function categoryScreen(budget, id) {
  const category = active(budget).find(c => c.id === id);
  if (id && !category) return null;
  const { each, payday, every } = words(budget);
  const others = active(budget).filter(c => c !== category);
  const newId = crypto.randomUUID();
  const change = values => b =>
    saveItem(b, 'categories', { ...b.categories.find(c => c.id === id), ...values });
  const keep = checkBox({ label: `Keep what’s left ${payday}`, checked: category?.keep });

  const save = async (next, text, undo = null) => {
    leave();
    if (await commit(next)) toast(text, undo && { label: 'Undo', run: () => commit(undo) });
  };

  return h('main', { className: 'entry' },
    titleBar(category ? 'Change category' : 'Add category', leave),
    form({
      button: 'Save',
      fields: [
        textField({
          label: 'Name', value: category?.name, placeholder: 'Pets', missing: 'Enter a name',
          check: name => others.some(c => c.name.toLowerCase() === name.toLowerCase())
            && 'You already have a category with this name',
        }),
        moneyField({
          label: `Hold ${each}`, optional: true,
          value: category?.hold ? plainMoney(category.hold) : '',
          hint: `Comes out of safe to spend now and ${every}. Leave empty to hold nothing.`,
        }),
      ],
      extra: [h('div', {}, keep.node,
        h('p', { className: 'hint' }, 'If this is off, money you didn’t use goes back to safe to spend.'))],
      submit([name, hold]) {
        const values = { name, hold: hold ?? 0, keep: keep.input.checked };
        return save(category ? change(values)
          : b => saveItem(b, 'categories', { id: newId, ...values }),
        category ? 'Changes saved' : `${name} added`);
      },
    }),
    category && (others.length ? h('button', {
      type: 'button', className: 'danger',
      onclick(event) {
        event.currentTarget.disabled = true;
        save(change({ removed: true }), `${category.name} removed. Its expenses stay`, change({ removed: false }));
      },
    }, 'Remove category') : h('p', { className: 'hint' }, 'This is your only category, so it can’t be removed.')));
}
