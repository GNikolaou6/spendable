// The list of categories, opened from Settings, and the screen to add or change one.

import { today } from './dates.js';
import { categoryName } from './defaults.js';
import { saveItem, summary } from './engine.js';
import { t } from './language.js';
import { CURRENCIES, currencyNow, money, plainMoney } from './money.js';
import { leave } from './route.js';
import { commit } from './store.js';
import { checkBox, form, h, moneyField, textField, titleBar, toast } from './ui.js';

const active = budget => budget.categories.filter(c => !c.removed);

function note(held) {
  if (!held) return t`Doesn’t hold money`;
  return held.kept ? t`${money(held.left)} left, with ${money(held.kept)} kept from before`
    : t`${money(held.left)} left of ${money(held.hold)}`;
}

const holds = () => money(CURRENCIES[currencyNow()].holds);

// When income varies, a pay period is a calendar month.
const words = budget => (budget.pay.varies ? {
  held: amount => t`${amount} held each month`,
  none: t`A category can hold money each month, such as ${holds()} for Health.`,
  hold: t`Hold each month`,
  hint: t`Comes out of safe to spend now and on the 1st of every month. Leave empty to hold nothing.`,
  keep: t`Keep what’s left on the 1st`,
} : {
  held: amount => t`${amount} held from each paycheck`,
  none: t`A category can hold money from each paycheck, such as ${holds()} for Health.`,
  hold: t`Hold from each paycheck`,
  hint: t`Comes out of safe to spend now and on every payday. Leave empty to hold nothing.`,
  keep: t`Keep what’s left on payday`,
});

export function categoriesScreen(budget) {
  const { held: heldText, none } = words(budget);
  const { held, holding } = summary(budget, today());
  return h('main', { className: 'categories' },
    h('h1', {}, t`Categories`),
    h('p', { className: 'lead' }, holding ? heldText(money(holding)) : none),
    h('a', { className: 'button main', href: '#category' }, t`Add category`),
    h('ul', {}, active(budget).map(c => {
      const own = held.find(x => x.category === c.id);
      return h('li', {}, h('a', { href: `#category/${c.id}` },
        h('span', { className: 'row' }, h('span', {}, categoryName(c)), h('small', {}, note(own))),
        own && h('span', {}, money(own.hold))));
    })));
}

export function categoryScreen(budget, id) {
  const category = active(budget).find(c => c.id === id);
  if (id && !category) return null;
  const text = words(budget);
  const shown = category && categoryName(category);
  const others = active(budget).filter(c => c !== category);
  const newId = crypto.randomUUID();
  const change = values => b =>
    saveItem(b, 'categories', { ...b.categories.find(c => c.id === id), ...values });
  const keep = checkBox({ label: text.keep, checked: category?.keep });

  const save = async (next, text, undo = null) => {
    leave();
    if (await commit(next)) toast(text, undo && { label: t`Undo`, run: () => commit(undo) });
  };

  return h('main', { className: 'entry' },
    titleBar(category ? t`Change category` : t`Add category`, leave),
    form({
      button: t`Save`,
      fields: [
        textField({
          label: t`Name`, value: shown, placeholder: t`Pets`, missing: t`Enter a name`,
          check: name => others.some(c => categoryName(c).toLowerCase() === name.toLowerCase())
            && t`You already have a category with this name`,
        }),
        moneyField({
          label: text.hold, optional: true,
          value: category?.hold ? plainMoney(category.hold) : '',
          hint: text.hint,
        }),
      ],
      extra: [h('div', {}, keep.node,
        h('p', { className: 'hint' }, t`If this is off, money you didn’t use goes back to safe to spend.`))],
      submit([name, hold]) {
        // A name that wasn't changed stays as it's stored, so it still follows the language.
        const values = { name: name === shown ? category.name : name, hold: hold ?? 0, keep: keep.input.checked };
        return save(category ? change(values)
          : b => saveItem(b, 'categories', { id: newId, ...values }),
        category ? t`Changes saved` : t`${name} added`);
      },
    }),
    category && (others.length ? h('button', {
      type: 'button', className: 'danger',
      onclick(event) {
        event.currentTarget.disabled = true;
        save(change({ removed: true }), t`${shown} removed. Its expenses stay`, change({ removed: false }));
      },
    }, t`Remove category`) : h('p', { className: 'hint' }, t`This is your only category, so it can’t be removed.`)));
}
