// Turns a budget into the text of a backup file, and checks a file before it's used.
// Nothing here touches the screen or storage.

import { isDate } from './dates.js';
import { KINDS, nextPayday, PAY_EVERY, REPEATS, upgrade } from './engine.js';
import { t } from './language.js';
import { CURRENCIES } from './money.js';

// 1 had one savings total instead of accounts. 2 had no wealth. 3 had only regular paychecks.
// 4 had only dollars. 5 had only paychecks two weeks apart.
const VERSION = 6;

export const makeBackup = (budget, saved) =>
  JSON.stringify({ app: 'spendable', version: VERSION, saved, budget }, null, 1);

// ---------- What a budget must look like ----------

const isObject = v => typeof v === 'object' && v !== null && !Array.isArray(v);
const fits = shape => v => isObject(v) && Object.entries(shape).every(([key, ok]) => ok(v[key]));
const maybe = ok => v => v == null || ok(v);
const flag = maybe(v => typeof v === 'boolean');
const id = v => typeof v === 'string' && /^[a-z0-9][\w:.-]{0,99}$/i.test(v);
const name = v => typeof v === 'string' && v.trim() !== '' && v.length <= 100;
const signed = v => Number.isSafeInteger(v) && Math.abs(v) < 1e15;
// Or pesos.
const cents = v => signed(v) && v >= 0;
const date = v => isDate(v) && v >= '2000-01-01' && v <= '2100-12-31';
const repeat = v => typeof v === 'string' && Object.hasOwn(REPEATS, v);
const day = v => Number.isInteger(v) && v >= 1 && v <= 31;
const month = v => typeof v === 'string' && date(`${v}-01`);
const byId = ok => v => isObject(v) && Object.entries(v).every(([key, x]) => id(key) && ok(x));
const list = shape => v => Array.isArray(v) && v.every(fits({ id, ...shape }))
  && new Set(v.map(item => item.id)).size === v.length;

const looksRight = fits({
  currency: maybe(v => typeof v === 'string' && Object.hasOwn(CURRENCIES, v)),
  pay: fits({
    amount: cents, slot: date, date: maybe(date), once: maybe(cents), varies: flag,
    every: maybe(v => PAY_EVERY.includes(v)), day: maybe(day),
  }),
  periods: list({
    date, amount: cents, saving: byId(cents), split: byId(cents),
    holds: maybe(byId(fits({ hold: cents, keep: flag }))),
  }),
  extras: list({ date, amount: cents }),
  purchases: list({ date, amount: cents, category: id }),
  categories: list({ name, hold: cents, keep: flag, removed: flag }),
  bills: list({ name, amount: cents, repeat, day, next: date, from: date }),
  payments: list({
    bill: id, name, amount: cents, due: date, from: date, paid: date, skipped: flag,
    usual: fits({ amount: cents, repeat, day }),
  }),
  accounts: list({ name, opening: cents, perPaycheck: cents, removed: flag }),
  goals: list({ name, target: maybe(cents), start: cents, perPaycheck: cents, removed: flag }),
  moves: list({
    move: id, date, amount: v => signed(v) && v !== 0, goal: maybe(id), account: maybe(id), outside: flag,
  }),
  holdings: list({ name, kind: v => KINDS.includes(v), removed: flag }),
  checkIns: v => list({ amounts: byId(cents) })(v) && v.every(c => month(c.id)),
  backedUp: maybe(date),
});

// The parts also have to agree with each other.
function fitsTogether({
  periods, categories, purchases, accounts, goals, moves, holdings, checkIns, ...rest
}) {
  const has = (items, key) => items.some(item => item.id === key);
  return periods.length > 0
    && periods.every((p, i) => !i || periods[i - 1].date <= p.date)
    && periods.at(-1).date <= nextPayday(rest)
    && categories.some(c => !c.removed)
    && purchases.every(p => has(categories, p.category))
    && periods.every(p => Object.keys(p.saving).every(key => has(accounts, key)))
    && moves.every(m => m.goal == null || has(goals, m.goal))
    && moves.every(m => m.account == null || has(accounts, m.account))
    && !holdings.some(a => has(accounts, a.id))
    && checkIns.every(c => Object.keys(c.amounts).every(key => has(accounts, key) || has(holdings, key)))
    // Money moved between goals stays in the same accounts, so it adds up to nothing.
    && moves.filter(m => m.account == null).reduce((total, m) => total + m.amount, 0) === 0;
}

function upgraded(file) {
  try {
    return file.version < VERSION ? upgrade(file.budget) : file.budget;
  } catch {
    return null;
  }
}

// Returns { budget, saved }, or { problem } with what to tell the person.
export function readBackup(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    file = null;
  }
  if (!isObject(file) || file.app !== 'spendable') {
    return { problem: t`That file isn’t a Spendable backup, or it’s damaged. Nothing was changed.` };
  }
  if (Number.isInteger(file.version) && file.version > VERSION) {
    return { problem: t`That backup is from a newer version. Reload this page, then try again.` };
  }
  const budget = upgraded(file);
  if (![1, 2, 3, 4, 5, VERSION].includes(file.version) || !date(file.saved) || !looksRight(budget) || !fitsTogether(budget)) {
    return { problem: t`That backup is damaged. Nothing was changed.` };
  }
  return { budget, saved: file.saved };
}
