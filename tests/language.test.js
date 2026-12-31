import { categoryName, defaultCategories } from '../app/js/defaults.js';
import { capital, translate } from '../app/js/language.js';
import { same, test } from './check.js';
import { textsIn } from './texts.js';

const say = (texts, parts, ...values) => translate(texts, parts, values);

test('A translation can put the values in another order, and a missing one stays in English', () => {
  const parts = ['', ' added to ', ''];
  same(say({ '{0} added to {1}': 'En {1} van {0}' }, parts, '$5', 'Fun'), 'En Fun van $5');
  same(say({}, parts, '$5', 'Fun'), '$5 added to Fun');
  same(say({}, parts, '{1}', '$&'), '{1} added to $&');
  same(say({}, ['Save']), 'Save');
  same(capital('ñandú'), 'Ñandú');
});

test('Every text in a file is found, including one inside another', () => {
  const code = [
    '// `not` this t`one`', 'const b = t`Save`;', 'const c = `#bill/${id}`;',
    "const d = t`${f({ a: '}' })} of ${x ? t`${n} bills` : t`1 bill`} left`;", 'const e = `${t`Paid`} ${cat`No`}`;',
  ];
  same(textsIn(code.join('\n')), ['Save', '{0} bills', '1 bill', '{0} of {1} left', 'Paid']);
});

test('First categories keep their stored name and show it in the chosen language until renamed', () => {
  const [first] = defaultCategories();
  same([first.id, first.name], ['eating-out', 'Eating out']);
  same(categoryName({ ...first, name: 'Restaurants' }), 'Restaurants');
  same(categoryName({ id: 'x1', name: 'Fun' }), 'Fun');
  same(new Set(defaultCategories().map(c => c.id)).size, 6);
});
