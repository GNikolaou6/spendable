// The categories a new budget starts with. They're saved in English and shown in the
// language of the app, unless they were renamed.

import { t } from './language.js';

const DEFAULTS = [
  ['eating-out', 'Eating out', t`Eating out`],
  ['transport', 'Transport', t`Transport`],
  ['shopping', 'Shopping', t`Shopping`],
  ['health', 'Health', t`Health`],
  ['fun', 'Fun', t`Fun`],
  ['other', 'Other', t`Other`],
];

export const defaultCategories = () =>
  DEFAULTS.map(([id, name]) => ({ id, name, hold: 0, keep: false }));

export function categoryName({ id, name }) {
  const [, original, shown] = DEFAULTS.find(([known]) => known === id) ?? [];
  return name === original ? shown : name;
}
