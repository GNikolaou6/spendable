// Every money rule in the app, explained in docs/money-rules.md.
// Nothing here touches the screen or storage: each function takes a budget and
// returns an answer or a new budget. Amounts are whole cents, or whole pesos.
//
// The budget:
//   currency    'USD' or 'COP'. Budgets from before there was a choice don't have it, and are
//               in dollars.
//   pay         { amount, every, day, slot, date, once }  the next paycheck. `every` is one
//               of PAY_EVERY; without it, paychecks are two weeks apart. `day` is the day
//               of the month to aim for when it's 'month'. `slot` is its regular
//               date; `date` and `once` are a different date or amount for this one only.
//               With `varies`, no paycheck arrives by itself. A period is then a calendar
//               month, and all income is in `extras`.
//   periods     [{ id, date, amount, saving, split, holds }]  one per paycheck that has
//               arrived, oldest first. `saving` is how much went to each savings
//               account and `split` how much of it was for each goal. `holds` is filled
//               in when the period closes, so later changes to a category can't rewrite
//               the past.
//   extras      [{ id, date, amount }]  called income on screen when it varies. Money moved
//               to savings along with it is a move with the same id.
//   purchases   [{ id, date, amount, category }]  called expenses on screen
//   categories  [{ id, name, hold, keep, removed }]
//   bills       [{ id, name, amount, repeat, day, next, from }]  `next` is the earliest
//               date not paid yet; paychecks from `from` until then share it.
//   payments    [{ id, bill, name, amount, due, from, paid, skipped }]
//   accounts    [{ id, name, opening, perPaycheck, removed }]  savings accounts
//   goals       [{ id, name, target, start, perPaycheck, removed }]  shares of all the
//               savings together, whichever accounts they're in
//   moves       [{ id, move, date, amount, goal, account, outside }]  money into (+) or
//               out of (−) a goal, or General savings when `goal` is null. `account` is
//               the savings account that changed. Moving between two goals changes none,
//               and makes two parts with the same `move`. `outside` never touched safe
//               to spend, such as interest.
//   holdings    [{ id, name, kind, removed }]  accounts that only count toward wealth, such
//               as retirement. `kind` is one of KINDS. What is 'owed' is subtracted.
//   checkIns    [{ id, amounts }]  one per month, with the month as its id: '2027-01'.
//               `amounts` is what each holding or savings account held at its end.
//   backedUp    when a backup was last saved, if ever
//
// When this changes, `upgrade` and the checks in backup.js have to change too.

import { addDays, addMonths, addMonthsTo, daysBetween, monthOf } from './dates.js';

// 'halves' is the 15th and the 30th.
export const PAY_EVERY = ['twoWeeks', 'halves', 'month'];
export const REMIND_DAYS = 3;
// How far ahead bills are set aside when income varies.
export const AHEAD_DAYS = 30;

export const REPEATS = {
  once: null,
  week: { days: 7 },
  twoWeeks: { days: 14 },
  month: { months: 1 },
  threeMonths: { months: 3 },
  sixMonths: { months: 6 },
  year: { months: 12 },
};

export const KINDS = ['bank', 'retirement', 'investing', 'other', 'owed'];

const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);
const added = amounts => sum(Object.values(amounts), amount => amount);
const last = list => list[list.length - 1];

// ---------- Paydays ----------

export const nextPayday = budget => budget.pay.date ?? budget.pay.slot;

const dayOf = date => Number(date.slice(8));

// The first 15th or 30th after a date. In February, the last day stands for the 30th.
export function nextHalf(date) {
  const second = addMonths(date, 0, 30);
  return dayOf(date) < 15 ? addMonths(date, 0, 15) : date < second ? second : addMonths(date, 1, 15);
}

const afterPay = pay => slot => (pay.varies ? addMonths(slot, 1)
  : pay.every === 'halves' ? nextHalf(slot)
    : pay.every === 'month' ? addMonths(slot, 1, pay.day ?? dayOf(slot)) : addDays(slot, 14));

// The regular payday after the next one.
export const paydayAfter = ({ pay }) => afterPay(pay)(pay.slot);

const regular = (amount, slot, every = 'twoWeeks', day = dayOf(slot)) =>
  ({ amount, every, ...(every === 'month' && { day }), slot, date: null, once: null });

const varying = today =>
  ({ amount: 0, slot: `${addMonthsTo(monthOf(today), 1)}-01`, date: null, once: null, varies: true });

// Without a `payday`, income varies.
export function startBudget({ today, onHand, payAmount, payday = null, every, categories = [], currency = 'USD' }) {
  return {
    currency,
    pay: payday ? regular(payAmount, payday, every) : varying(today),
    periods: [{ id: 'start', date: today, amount: onHand, saving: {}, split: {}, holds: null }],
    extras: [],
    purchases: [],
    categories,
    bills: [],
    payments: [],
    accounts: [],
    goals: [],
    moves: [],
    holdings: [],
    checkIns: [],
  };
}

// Brings a budget saved by an earlier version up to date.
export function upgrade(budget) {
  if (!budget) return budget;
  const now = withOwnIds('savings' in budget ? withAccounts(budget) : budget);
  return 'holdings' in now ? now : { ...now, holdings: [], checkIns: [] };
}

// Moving a payday back could once give two pay periods the same id, and a backup with
// that is refused.
function withOwnIds(budget) {
  const { periods } = budget;
  if (new Set(periods.map(p => p.id)).size === periods.length) return budget;
  return { ...budget, periods: periods.map((p, i) => (i ? { ...p, id: `pay-${i}` } : p)) };
}

// Before there could be several savings accounts, there was one total.
function withAccounts(budget) {
  const { savings: { opening, perPaycheck }, ...rest } = budget;
  const id = 'savings';
  const used = opening !== 0 || perPaycheck !== 0 || rest.goals.length > 0 || rest.moves.length > 0;
  const alone = part => rest.moves.filter(m => m.move === part.move).length === 1;
  return {
    ...rest,
    accounts: used ? [{ id, name: 'Savings account', opening, perPaycheck, removed: false }] : [],
    periods: rest.periods.map(p => ({ ...p, saving: p.saving === 0 ? {} : { [id]: p.saving } })),
    moves: rest.moves.map(m => ({ ...m, account: alone(m) ? id : null })),
  };
}

const holdsNow = budget => Object.fromEntries(
  budget.categories.filter(c => !c.removed && c.hold > 0)
    .map(c => [c.id, { hold: c.hold, keep: Boolean(c.keep) }]));

// What each account or goal in the list gets from a paycheck.
const perPaycheckNow = list => Object.fromEntries(
  list.filter(i => !i.removed && i.perPaycheck > 0).map(i => [i.id, i.perPaycheck]));

// Adds every paycheck, or month when income varies, that has arrived since the app was
// last open. Running it twice changes nothing.
export function catchUp(budget, today) {
  let { pay, periods } = budget;
  const { varies } = pay;
  const after = afterPay(pay);
  while ((pay.date ?? pay.slot) <= today) {
    const closing = { ...last(periods), holds: holdsNow(budget) };
    periods = [...periods.slice(0, -1), closing, {
      // Counted, because two can have the same regular date after a change.
      id: `${varies ? 'month' : 'pay'}-${periods.length}`,
      date: pay.date ?? pay.slot,
      amount: pay.once ?? pay.amount,
      saving: varies ? {} : perPaycheckNow(budget.accounts),
      split: varies ? {} : perPaycheckNow(budget.goals),
      holds: null,
    }];
    pay = { ...pay, slot: after(pay.slot), date: null, once: null };
  }
  return periods === budget.periods ? budget : { ...budget, pay, periods };
}

// Changes the next paycheck. With `only`, the ones after it stay as they were. The 15th and
// 30th are fixed, so there a different date is always for this one only.
export function changePaycheck(budget, { amount, date, only }) {
  const { pay } = budget;
  const moved = date === pay.slot ? null : date;
  if (only) return { ...budget, pay: { ...pay, date: moved, once: amount === pay.amount ? null : amount } };
  if (!moved || pay.every === 'halves') return { ...budget, pay: { ...pay, amount, date: moved, once: null } };
  return { ...budget, pay: regular(amount, date, pay.every) };
}

// Stops paychecks from arriving by themselves. The amounts saved from each one are
// cleared, since nothing would move them.
export function makeVarying(budget, today) {
  const clear = list => list.map(item => ({ ...item, perPaycheck: 0 }));
  return { ...budget, pay: varying(today), accounts: clear(budget.accounts), goals: clear(budget.goals) };
}

// Paychecks arrive by themselves from `payday` on.
export const makeRegular = (budget, { amount, payday, every }) =>
  ({ ...budget, pay: regular(amount, payday, every) });

// Changes every amount to the other currency. `rate` is how many pesos one dollar is.
export function changeCurrency(budget, currency, rate) {
  if ((budget.currency ?? 'USD') === currency) return budget;
  const [times, per] = currency === 'COP' ? [rate, 100] : [100, rate];
  // The same up and down, so money moved between two goals still adds up to nothing.
  const to = amount => amount && Math.sign(amount) * Math.round(Math.abs(amount) * times / per);
  const each = amounts => Object.fromEntries(Object.entries(amounts).map(([key, amount]) => [key, to(amount)]));
  const all = (list, ...keys) => list.map(item => ({
    ...item, ...Object.fromEntries(keys.map(key => [key, to(item[key])])),
  }));
  const next = {
    ...budget,
    currency,
    pay: { ...budget.pay, amount: to(budget.pay.amount), once: to(budget.pay.once) },
    periods: all(budget.periods, 'amount').map(p => ({
      ...p, saving: each(p.saving), split: each(p.split),
      holds: p.holds && Object.fromEntries(Object.entries(p.holds).map(([key, h]) => [key, { ...h, hold: to(h.hold) }])),
    })),
    extras: all(budget.extras, 'amount'),
    purchases: all(budget.purchases, 'amount'),
    categories: all(budget.categories, 'hold'),
    bills: all(budget.bills, 'amount'),
    payments: all(budget.payments, 'amount').map(p => ({ ...p, usual: { ...p.usual, amount: to(p.usual.amount) } })),
    accounts: all(budget.accounts, 'opening', 'perPaycheck'),
    goals: all(budget.goals, 'target', 'start', 'perPaycheck'),
    // A few pesos can be less than a cent.
    moves: all(budget.moves, 'amount').filter(m => m.amount !== 0),
    checkIns: budget.checkIns.map(c => ({ ...c, amounts: each(c.amounts) })),
  };
  return evenOut(savingsSummary(budget), next);
}

// Rounding many amounts can leave savings a few cents or pesos short. This adds them back,
// so a goal that was reached still is, and goals never hold more than there is.
function evenOut(before, budget) {
  const short = (was, is) => (was >= 0 && is < 0 ? -is : 0);
  const top = (list, id, key, amount) => (amount
    ? list.map(item => (item.id === id ? { ...item, [key]: item[key] + amount } : item)) : list);
  let { accounts, goals } = budget;
  const now = savingsSummary(budget);
  now.goals.forEach(({ id, saved, target }, i) => {
    const was = before.goals[i];
    goals = top(goals, id, 'start', short(was.saved, saved)
      || (target ? short(was.saved - was.target, saved - target) : 0));
  });
  now.accounts.forEach(({ id, balance }, i) => {
    accounts = top(accounts, id, 'opening', short(before.accounts[i].balance, balance));
  });
  const first = now.accounts[0]?.id;
  const then = savingsSummary({ ...budget, accounts, goals });
  accounts = top(accounts, first, 'opening', short(before.general, then.general));
  accounts = top(accounts, first, 'perPaycheck', short(before.generalPerPaycheck, then.generalPerPaycheck));
  return { ...budget, accounts, goals };
}

// Whether the current period began with a paycheck or the money in hand at setup.
export const startedWithMoney = budget => !last(budget.periods).id.startsWith('month');

// Corrects the money that started the current pay period.
export const correctCurrent = (budget, amount) => ({
  ...budget,
  periods: budget.periods.map(p => (p === last(budget.periods) ? { ...p, amount } : p)),
});

// Start dates of the pay periods, real ones first, then expected ones up to `until`.
function paydays(budget, until) {
  const dates = budget.periods.map(p => p.date);
  const after = afterPay(budget.pay);
  for (let date = nextPayday(budget), slot = budget.pay.slot; date < until;) {
    dates.push(date);
    slot = after(slot);
    date = slot;
  }
  return dates;
}

// ---------- Expenses and extra money ----------

// `list` is 'purchases' or 'extras'. Saving the same id again replaces it, so a
// repeated save can't add a second copy.
export const saveItem = (budget, list, item) => ({
  ...budget,
  [list]: budget[list].some(i => i.id === item.id)
    ? budget[list].map(i => (i.id === item.id ? item : i))
    : [...budget[list], item],
});

export const removeItem = (budget, list, id) =>
  ({ ...budget, [list]: budget[list].filter(i => i.id !== id) });

// Both lists together, newest day first and the latest added first within a day.
export const activity = budget => ['purchases', 'extras']
  .flatMap(list => budget[list].map((item, i) => ({ ...item, list, i })))
  .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.i - a.i));

// ---------- Bills ----------

export function dueAfter(bill, due) {
  const step = REPEATS[bill.repeat];
  if (!step) return null;
  return step.days ? addDays(due, step.days) : addMonths(due, step.months, bill.day);
}

export const newBill = (budget, { id, name, amount, repeat, next }) => ({
  id, name, amount, repeat, next,
  day: Number(next.slice(8)),
  from: last(budget.periods).date,
});

// The part of one bill taken from each paycheck: [{ date, amount }]. The parts
// always add up to the exact amount.
export function shares(budget, { amount, from, due, paid = null }) {
  const reached = date => date < due && (!paid || date <= paid);
  const known = paydays(budget, due);
  let dates = known.filter(date => date >= from && reached(date));
  if (!dates.length) dates = [last(known.filter(reached)) ?? known[0]];
  return dates.map((date, i) => ({
    date,
    amount: Math.floor(amount * (i + 1) / dates.length) - Math.floor(amount * i / dates.length),
  }));
}

// Unpaid due dates of a bill, for as long as `counts` says yes to { from, due }.
function unpaid(bill, counts) {
  const list = [];
  for (let { from, next: due } = bill; due && counts({ from, due }); from = due, due = dueAfter(bill, due)) {
    list.push({ bill: bill.id, name: bill.name, amount: bill.amount, from, due });
  }
  return list;
}

// With regular paychecks, each one takes its part. When income varies there's nothing to
// split a bill across, so all of it is set aside once it's due soon enough.
function unpaidShares(budget, today) {
  if (budget.pay.varies) {
    const until = addDays(today, AHEAD_DAYS);
    const { date } = last(budget.periods);
    return budget.bills.flatMap(bill => unpaid(bill, ({ due }) => due <= until))
      .map(({ amount }) => ({ date, amount }));
  }
  const until = nextPayday(budget);
  return budget.bills.flatMap(bill => unpaid(bill, ({ from }) => from < until))
    .flatMap(item => shares(budget, item));
}

const billShares = (budget, today) => [
  ...budget.payments.flatMap(item => shares(budget, item)), ...unpaidShares(budget, today)];

// Everything set aside so far for bills that aren't paid yet.
export const setAside = (budget, today) =>
  sum(unpaidShares(budget, today).filter(s => s.date <= last(budget.periods).date), s => s.amount);

// Marks the earliest unpaid date as paid. A skipped bill counts as nothing. With `due`,
// nothing happens unless that is still the date to pay, so a repeated tap can't pay the
// next one too.
export function settleBill(budget, billId, { paid, amount, skipped = false, due = null }) {
  const bill = budget.bills.find(b => b.id === billId);
  if (!bill || (due && bill.next !== due)) return budget;
  const payment = {
    id: `${bill.id}:${bill.next}`, bill: bill.id, name: bill.name,
    amount: skipped ? 0 : amount ?? bill.amount,
    due: bill.next, from: bill.from, paid, skipped,
    usual: { amount: bill.amount, repeat: bill.repeat, day: bill.day },
  };
  const next = dueAfter(bill, bill.next);
  return {
    ...budget,
    payments: [...budget.payments.filter(p => p.id !== payment.id), payment],
    bills: next
      ? budget.bills.map(b => (b === bill ? { ...bill, from: bill.next, next } : b))
      : budget.bills.filter(b => b !== bill),
  };
}

// Only the latest payment of a bill can be taken back, and not after the bill was removed.
export const canUnsettle = (budget, payment) => {
  const bill = budget.bills.find(b => b.id === payment.bill);
  return bill ? bill.from === payment.due : payment.usual.repeat === 'once';
};

// Makes a paid or skipped bill unpaid again.
export function unsettleBill(budget, paymentId) {
  const payment = budget.payments.find(p => p.id === paymentId);
  if (!payment || !canUnsettle(budget, payment)) return budget;
  const bill = budget.bills.find(b => b.id === payment.bill)
    ?? { id: payment.bill, name: payment.name, ...payment.usual };
  return saveItem(removeItem(budget, 'payments', paymentId), 'bills',
    { ...bill, next: payment.due, from: payment.from });
}

// Changes a bill from its next due date on. Payments already made stay as they are.
export const editBill = (bill, { name, amount, repeat, next }) => ({
  ...bill, name, amount, repeat, next,
  // The 31st stays the aim while a shorter month shows the 30th.
  day: next === bill.next ? bill.day : Number(next.slice(8)),
});

// What to show for each bill, earliest first.
export function billList(budget, today) {
  const current = last(budget.periods).date;
  const { varies } = budget.pay;
  return budget.bills.map(bill => {
    const days = daysBetween(today, bill.next);
    const parts = varies ? [{ date: current, amount: days <= AHEAD_DAYS ? bill.amount : 0 }]
      : shares(budget, { amount: bill.amount, from: bill.from, due: bill.next });
    return {
      id: bill.id, name: bill.name, amount: bill.amount, repeat: bill.repeat,
      due: bill.next, days,
      setAside: sum(parts.filter(p => p.date <= current), p => p.amount),
      // The day it will be set aside, if that's still to come.
      waits: varies && days > AHEAD_DAYS ? addDays(bill.next, -AHEAD_DAYS) : null,
      status: days < 0 ? 'late' : days <= REMIND_DAYS ? 'due' : 'ahead',
    };
  }).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.name.localeCompare(b.name)));
}

// ---------- Safe to spend ----------

// One entry per pay period, oldest first. The last one is the current period.
export function periodResults(budget, today) {
  const byPayday = billShares(budget, today);
  const names = new Map(budget.categories.map(c => [c.id, c.name]));
  let carried = 0;
  let pots = {};

  return budget.periods.map((period, i) => {
    const end = budget.periods[i + 1]?.date ?? nextPayday(budget);
    const isLast = i === budget.periods.length - 1;
    // The current period stays open until the next paycheck is added.
    const inside = item => item.date >= period.date && (isLast || item.date < end);

    const spentBy = {};
    for (const p of budget.purchases.filter(inside)) {
      spentBy[p.category] = (spentBy[p.category] ?? 0) + p.amount;
    }
    const spent = added(spentBy);

    const holds = period.holds ?? holdsNow(budget);
    const held = [...new Set([...Object.keys(holds), ...Object.keys(pots)])].map(id => {
      const hold = holds[id]?.hold ?? 0;
      const available = hold + (pots[id] ?? 0);
      const used = Math.min(available, spentBy[id] ?? 0);
      return {
        category: id, name: names.get(id), hold, kept: pots[id] ?? 0,
        spent: spentBy[id] ?? 0, left: available - used, keep: holds[id]?.keep ?? false,
      };
    });

    const extra = sum(budget.extras.filter(inside), e => e.amount);
    const bills = sum(byPayday.filter(s => s.date === period.date), s => s.amount);
    const moved = sum(budget.moves.filter(m => !m.outside && inside(m)), m => m.amount);
    const saving = added(period.saving) + moved;
    const covered = sum(held, h => Math.min(h.spent, h.hold + h.kept));
    const holding = sum(held, h => h.hold);
    // Money kept in a category that no longer holds any goes back to safe to spend.
    const released = isLast
      ? sum(held.filter(h => h.kept && !(h.category in holds)), h => h.left) : 0;

    const safe = carried + period.amount + extra - bills - saving - holding
      - (spent - covered) + released;

    const result = {
      date: period.date, end, carried, paycheck: period.amount, extra, bills, saving,
      held: held.filter(h => h.category in holds), holding,
      otherSpending: spent - covered, released, spent, safe,
    };

    pots = {};
    let returned = 0;
    for (const h of held) {
      if (h.keep) pots[h.category] = h.left;
      else returned += h.left;
    }
    carried = safe + returned;
    return result;
  });
}

export function summary(budget, today) {
  const now = last(periodResults(budget, today));
  const days = budget.pay.varies ? AHEAD_DAYS : Math.max(1, daysBetween(today, now.end));
  const bills = billList(budget, today);
  return {
    ...now,
    days,
    perDay: Math.max(0, Math.floor(now.safe / days)),
    nextBill: bills[0] ?? null,
    reminders: bills.filter(b => b.status !== 'ahead'),
  };
}

// ---------- Savings ----------

export function savingsSummary(budget) {
  const accounts = budget.accounts.filter(a => !a.removed).map(({ id, name, opening, perPaycheck }) => ({
    id, name, perPaycheck,
    balance: opening + sum(budget.periods, p => p.saving[id] ?? 0)
      + sum(budget.moves.filter(m => m.account === id), m => m.amount),
  }));
  const goals = budget.goals.filter(g => !g.removed).map(g => {
    const saved = g.start
      + sum(budget.periods, p => p.split[g.id] ?? 0)
      + sum(budget.moves.filter(m => m.goal === g.id), m => m.amount);
    return {
      id: g.id, name: g.name, target: g.target, perPaycheck: g.perPaycheck, saved,
      progress: g.target ? Math.min(1, Math.max(0, saved / g.target)) : null,
    };
  });
  const total = sum(accounts, a => a.balance);
  const perPaycheck = sum(accounts, a => a.perPaycheck);
  return {
    total, perPaycheck, accounts, goals,
    general: total - sum(goals, g => g.saved),
    generalPerPaycheck: perPaycheck - sum(goals, g => g.perPaycheck),
  };
}

// Moves money between two places: 'safe', 'general' or a goal's id. `account` is where it
// goes into or comes out of. Money moved within savings stays in the account it's in.
export function moveMoney(budget, { id, date, amount, from, to, account }) {
  if (from === to) return budget;
  const outside = from !== 'safe' && to !== 'safe';
  const part = (place, signed, end) => ({
    id: `${id}-${end}`, move: id, date, amount: signed,
    goal: place === 'general' ? null : place, account: outside ? null : account, outside,
  });
  const parts = [];
  if (from !== 'safe') parts.push(part(from, -amount, 'out'));
  if (to !== 'safe') parts.push(part(to, amount, 'in'));
  return parts.reduce((all, p) => saveItem(all, 'moves', p), budget);
}

// Makes an account's balance equal to the bank's. The difference goes to General savings.
export function matchBank(budget, { id, date, account, balance }) {
  const now = savingsSummary(removeItem(budget, 'moves', id)).accounts.find(a => a.id === account);
  if (!now || now.balance === balance) return budget;
  return saveItem(budget, 'moves',
    { id, move: id, date, amount: balance - now.balance, goal: null, account, outside: true });
}

export const undoMove = (budget, id) =>
  ({ ...budget, moves: budget.moves.filter(m => m.move !== id) });

// Every move as { id, date, amount, from, to, account }, latest first. `bank` stands for a
// difference found by matching the bank.
export function moveList(budget) {
  const groups = new Map();
  budget.moves.forEach((part, i) => {
    groups.set(part.move, [...(groups.get(part.move) ?? []), { ...part, i }]);
  });
  return [...groups.values()].map(parts => {
    const out = parts.find(p => p.amount < 0);
    const into = parts.find(p => p.amount > 0);
    const [{ move, date, amount, account, outside, i }] = parts;
    const other = outside ? 'bank' : 'safe';
    const place = part => (part ? part.goal ?? 'general' : other);
    return { id: move, date, amount: Math.abs(amount), from: place(out), to: place(into), account, i };
  }).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.i - a.i));
}

// ---------- Wealth ----------

// How much an amount changed, and as a part of what it was. There's no such part when
// it started at nothing or below.
export const difference = (before, now) =>
  ({ change: now - before, part: before > 0 ? (now - before) / before : null });

// Every month that was filled in, oldest first, compared with the one filled in before
// it. `added` and `gone` are the accounts that only one of the two counts.
export function wealthMonths(budget) {
  const owed = new Set(budget.holdings.filter(a => a.kind === 'owed').map(a => a.id));
  const months = [...budget.checkIns].sort((a, b) => (a.id < b.id ? -1 : 1)).map(({ id, amounts }) => ({
    id, amounts, total: sum(Object.entries(amounts), ([key, amount]) => (owed.has(key) ? -amount : amount)),
  }));
  return months.map(({ id, amounts, total }, i) => {
    const before = months[i - 1];
    if (!before) return { id, total, before: null, change: 0, part: null, added: [], gone: [] };
    return {
      id, total, before: before.id, ...difference(before.total, total),
      added: Object.keys(amounts).filter(key => !(key in before.amounts)),
      gone: Object.keys(before.amounts).filter(key => !(key in amounts)),
    };
  });
}

// The month whose end is nearest.
export const wealthMonth = today =>
  (Number(today.slice(8)) <= 15 ? addMonthsTo(monthOf(today), -1) : monthOf(today));

// The month to ask for, from its last day through a week after it. Only for people who
// already do this.
export function wealthDue(budget, today) {
  const near = Number(today.slice(8)) <= 7 || monthOf(addDays(today, 1)) !== monthOf(today);
  const month = wealthMonth(today);
  return near && budget.checkIns.length > 0 && !budget.checkIns.some(c => c.id >= month) ? month : null;
}

// ---------- Backup ----------

const FIRST_BACKUP_DAYS = 7;

// Whether to ask for a backup: a week after setup for the first one, then from the last
// day of each month until one is saved. Balances to fill in come first, so they're in it.
export function backupDue(budget, today) {
  if (wealthDue(budget, today)) return false;
  if (!budget.backedUp) return daysBetween(budget.periods[0].date, today) >= FIRST_BACKUP_DAYS;
  const monthEnd = addDays(`${monthOf(addDays(today, 1))}-01`, -1);
  return budget.backedUp < monthEnd;
}
