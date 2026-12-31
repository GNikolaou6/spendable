import * as e from '../app/js/engine.js';
import { addDays, addMonths, daysBetween, isDate, today } from '../app/js/dates.js';
import { same, test } from './check.js';

const $ = dollars => Math.round(dollars * 100);

// Money in hand on Friday, January 1, with $1,800 arriving every second Friday from
// January 8.
const budget = (changes = {}) => ({
  ...e.startBudget({
    today: '2027-01-01', onHand: $(500), payAmount: $(1800), payday: '2027-01-08',
    categories: [
      { id: 'health', name: 'Health', hold: 0, keep: false },
      { id: 'fun', name: 'Fun', hold: 0, keep: false },
    ],
  }),
  ...changes,
});
const saving = (opening, perPaycheck, id = 'main') => [{ id, name: id, opening, perPaycheck, removed: false }];
const withBill = (b, bill) => ({ ...b, bills: [...b.bills, e.newBill(b, { id: bill.name, repeat: 'month', ...bill })] });
const spend = (b, date, amount, category = 'fun') =>
  ({ ...b, purchases: [...b.purchases, { id: `p${b.purchases.length}`, date, amount: $(amount), category }] });
const hold = (b, id, amount, keep = false) =>
  ({ ...b, categories: b.categories.map(c => (c.id === id ? { ...c, hold: $(amount), keep } : c)) });
const safe = (b, day) => e.summary(e.catchUp(b, day), day).safe;

// ---------- Dates ----------

test('Dates stay in the local day and move by days and months', () => {
  same(today(new Date(2027, 0, 5, 23, 59)), '2027-01-05');
  same(addDays('2027-02-28', 1), '2027-03-01');
  same(daysBetween('2027-03-10', '2027-03-24'), 14);
  same(addMonths('2027-12-15', 1), '2028-01-15');
  same(isDate('2027-02-29'), false);
  same(isDate('2028-02-29'), true);
});

test('A bill due on the 31st uses the last day of short months, then returns', () => {
  const bill = { repeat: 'month', day: 31 };
  same(e.dueAfter(bill, '2027-01-31'), '2027-02-28');
  same(e.dueAfter(bill, '2027-02-28'), '2027-03-31');
  same(e.dueAfter({ repeat: 'year', day: 29 }, '2028-02-29'), '2029-02-28');
  same(e.dueAfter({ repeat: 'once', day: 1 }, '2027-01-01'), null);
});

// ---------- The number ----------

test('The example in the money rules comes out at $800', () => {
  let b = budget({ accounts: saving(0, $(200)) });
  b = { ...b, periods: [{ ...b.periods[0], amount: $(40) }] };
  b = hold(e.catchUp(b, '2027-01-08'), 'health', 80);
  b = withBill(b, { name: 'Rent', amount: $(1400), next: '2027-02-05' });
  b = { ...b, extras: [{ id: 'x', date: '2027-01-09', amount: $(60) }] };
  b = spend(spend(b, '2027-01-10', 30, 'health'), '2027-01-11', 120);
  const s = e.summary(b, '2027-01-13');
  same([s.carried, s.paycheck, s.extra, s.bills, s.saving, s.holding, s.otherSpending],
    [40, 1800, 60, 700, 200, 80, 120].map($));
  same(s.safe, $(800));
  same([s.days, s.perDay], [9, 8888]);
});

test('A new budget starts with the money in hand, and savings wait for the next paycheck', () => {
  const b = budget({ accounts: saving(0, $(200)) });
  same(safe(b, '2027-01-01'), $(500));
  same(safe(b, '2027-01-08'), $(500 + 1800 - 200));
});

test('What is left or overspent carries into the next pay period', () => {
  same(safe(spend(budget(), '2027-01-02', 450), '2027-01-08'), $(1850));
  same(safe(spend(budget(), '2027-01-02', 650), '2027-01-08'), $(1650));
});

test('Overspending shows a negative number and nothing left per day', () => {
  const s = e.summary(spend(budget(), '2027-01-02', 650), '2027-01-02');
  same([s.safe, s.perDay], [$(-150), 0]);
});

// ---------- Paydays ----------

test('Every paycheck that arrived while the app was closed is added once', () => {
  const b = e.catchUp(budget(), '2027-02-10');
  same(b.periods.map(p => p.date), ['2027-01-01', '2027-01-08', '2027-01-22', '2027-02-05']);
  same(e.nextPayday(b), '2027-02-19');
  same(e.catchUp(b, '2027-02-10') === b, true);
});

test('A different date or amount affects one paycheck only', () => {
  const b = budget();
  const changed = { ...b, pay: { ...b.pay, date: '2027-01-07', once: $(1500) } };
  const after = e.catchUp(changed, '2027-01-22');
  same(after.periods.slice(1).map(p => [p.date, p.amount]),
    [['2027-01-07', $(1500)], ['2027-01-22', $(1800)]]);
});

test('Changing the usual paycheck leaves earlier ones alone', () => {
  const b = e.catchUp(budget(), '2027-01-08');
  const raised = e.catchUp({ ...b, pay: { ...b.pay, amount: $(2000) } }, '2027-01-22');
  same(raised.periods.map(p => p.amount), [500, 1800, 2000].map($));
});

test('The next paycheck can change once, or from then on', () => {
  const change = { amount: $(1500), date: '2027-01-07' };
  const list = b => e.catchUp(b, '2027-01-22').periods.slice(1).map(p => [p.date, p.amount]);
  same(list(e.changePaycheck(budget(), { ...change, only: true })),
    [['2027-01-07', $(1500)], ['2027-01-22', $(1800)]]);
  same(list(e.changePaycheck(budget(), { ...change, only: false })),
    [['2027-01-07', $(1500)], ['2027-01-21', $(1500)]]);
  const back = e.changePaycheck(e.changePaycheck(budget(), { ...change, only: true }),
    { amount: $(1800), date: '2027-01-08', only: true });
  same(back.pay, budget().pay);
});

test('Correcting this pay period changes the number by the difference', () => {
  const b = e.catchUp(budget(), '2027-01-08');
  same(safe(e.correctCurrent(b, $(1750)), '2027-01-08'), safe(b, '2027-01-08') - $(50));
});

// ---------- Expenses and extra money ----------

test('Saving the same expense twice keeps one copy, and saving again changes it', () => {
  const item = { id: 'a', date: '2027-01-02', amount: $(12), category: 'fun' };
  const once = e.saveItem(budget(), 'purchases', item);
  same(safe(e.saveItem(once, 'purchases', item), '2027-01-02'), $(488));
  same(safe(e.saveItem(once, 'purchases', { ...item, amount: $(20) }), '2027-01-02'), $(480));
});

test('Deleting an expense gives the money back, and undo takes it again', () => {
  const item = { id: 'a', date: '2027-01-02', amount: $(12), category: 'fun' };
  const gone = e.removeItem(e.saveItem(budget(), 'purchases', item), 'purchases', 'a');
  same(safe(gone, '2027-01-02'), $(500));
  same(safe(e.saveItem(gone, 'purchases', item), '2027-01-02'), $(488));
});

test('Moving an expense to an earlier pay period keeps the total right', () => {
  const later = e.catchUp(budget(), '2027-01-08');
  const item = { id: 'a', date: '2027-01-08', amount: $(12), category: 'fun' };
  const now = e.summary(e.saveItem(later, 'purchases', item), '2027-01-08');
  const moved = e.summary(e.saveItem(later, 'purchases', { ...item, date: '2027-01-02' }), '2027-01-08');
  same([now.safe, moved.safe], [$(2288), $(2288)]);
  same([now.spent, moved.spent], [$(12), 0]);
});

test('The list shows the newest day first, then the latest added', () => {
  let b = budget();
  for (const [id, date] of [['a', '2027-01-02'], ['b', '2027-01-03'], ['c', '2027-01-02']]) {
    b = e.saveItem(b, 'purchases', { id, date, amount: 100, category: 'fun' });
  }
  b = e.saveItem(b, 'extras', { id: 'x', date: '2027-01-04', amount: 100 });
  same(e.activity(b).map(i => i.id), ['x', 'b', 'c', 'a']);
});

// ---------- Bills ----------

test('A bill is split across the paychecks before it is due', () => {
  const b = withBill(e.catchUp(budget(), '2027-01-08'), { name: 'Rent', amount: $(1400), next: '2027-02-01' });
  same(safe(b, '2027-01-08'), $(500 + 1800 - 700));
  same(safe(b, '2027-01-22'), $(500 + 3600 - 1400));
});

test('With one paycheck left, it covers the whole bill', () => {
  const b = withBill(budget(), { name: 'Phone', amount: $(45), next: '2027-01-05' });
  same(safe(b, '2027-01-01'), $(455));
});

test('A bill due on payday is covered by the paychecks before that day', () => {
  const b = withBill(budget(), { name: 'Phone', amount: $(45), next: '2027-01-08', repeat: 'once' });
  same(safe(b, '2027-01-01'), $(455));
  const payday = e.summary(e.catchUp(b, '2027-01-08'), '2027-01-08');
  same([payday.carried, payday.bills], [$(455), 0]);
});

test('A month with three paychecks splits the next bill three ways', () => {
  let b = withBill(budget(), { name: 'Rent', amount: $(1000), next: '2027-04-01' });
  b = { ...b, bills: [{ ...b.bills[0], from: '2027-04-01', next: '2027-05-01' }] };
  b = { ...b, pay: { ...b.pay, slot: '2027-04-02' }, periods: [{ ...b.periods[0], date: '2027-03-20' }] };
  const parts = e.shares(b, { amount: $(1000), from: '2027-04-01', due: '2027-05-01' });
  same(parts, [
    { date: '2027-04-02', amount: 33333 },
    { date: '2027-04-16', amount: 33333 },
    { date: '2027-04-30', amount: 33334 },
  ]);
});

test('Paying a bill does not change the number when the amount is the same', () => {
  const b = withBill(e.catchUp(budget(), '2027-01-22'), { name: 'Rent', amount: $(1400), next: '2027-02-01' });
  const paid = e.settleBill(b, 'Rent', { paid: '2027-02-01' });
  same(safe(b, '2027-02-01'), safe(paid, '2027-02-01'));
  same([paid.bills[0].from, paid.bills[0].next], ['2027-02-01', '2027-03-01']);
});

test('Paying a different amount changes the number by the difference', () => {
  const b = withBill(e.catchUp(budget(), '2027-01-08'), { name: 'Power', amount: $(100), next: '2027-02-01' });
  const later = e.catchUp(b, '2027-01-22');
  const paid = e.settleBill(later, 'Power', { paid: '2027-02-01', amount: $(120) });
  same(safe(paid, '2027-02-01') - safe(later, '2027-02-01'), $(-20));
});

test('Paying early takes out what was not set aside yet', () => {
  const b = withBill(e.catchUp(budget(), '2027-01-08'), { name: 'Rent', amount: $(1400), next: '2027-02-01' });
  const paid = e.settleBill(b, 'Rent', { paid: '2027-01-10' });
  same(safe(paid, '2027-01-10'), $(500 + 1800 - 1400));
  same(safe(paid, '2027-01-22'), $(500 + 3600 - 1400));
});

test('Skipping a bill gives the money back', () => {
  const b = withBill(budget(), { name: 'Phone', amount: $(45), next: '2027-01-05' });
  const skipped = e.settleBill(b, 'Phone', { paid: '2027-01-05', skipped: true });
  same(safe(skipped, '2027-01-05'), $(500));
});

test('A one-time bill is finished once it is paid', () => {
  const b = withBill(budget(), { name: 'Tires', amount: $(200), next: '2027-01-05', repeat: 'once' });
  const paid = e.settleBill(b, 'Tires', { paid: '2027-01-05' });
  same([paid.bills.length, paid.payments.length], [0, 1]);
  same(safe(paid, '2027-01-05'), $(300));
});

test('A weekly bill counts every time it falls in the pay period', () => {
  const b = withBill(e.catchUp(budget(), '2027-01-08'), { name: 'Class', amount: $(10), next: '2027-01-12', repeat: 'week' });
  same(safe(b, '2027-01-08'), $(500 + 1800 - 20));
});

test('A late bill stays set aside and shows as late until it is marked', () => {
  const b = withBill(budget(), { name: 'Phone', amount: $(45), next: '2027-01-05' });
  const status = day => e.summary(e.catchUp(b, day), day).reminders.map(r => r.status);
  same(status('2027-01-01'), []);
  same(status('2027-01-02'), ['due']);
  same(status('2027-01-05'), ['due']);
  same(status('2027-01-06'), ['late']);
  same(safe(b, '2027-01-07'), $(455));
});

test('A repeated tap on Mark paid does not pay the next one too', () => {
  const b = withBill(budget(), { name: 'Phone', amount: $(45), next: '2027-01-05' });
  const pay = x => e.settleBill(x, 'Phone', { paid: '2027-01-05', due: '2027-01-05' });
  same(pay(pay(b)), pay(b));
  same(e.settleBill(b, 'gone', { paid: '2027-01-05' }) === b, true);
});

test('Marking a bill as not paid puts everything back', () => {
  for (const repeat of ['month', 'once']) {
    const b = withBill(budget(), { name: 'Rent', amount: $(1400), next: '2027-01-31', repeat });
    for (const how of [{ amount: $(1500) }, { skipped: true }]) {
      const paid = e.settleBill(b, 'Rent', { paid: '2027-01-02', ...how });
      same(e.unsettleBill(paid, 'Rent:2027-01-31'), b);
    }
  }
});

test('Only the latest payment can be taken back, and not for a removed bill', () => {
  let b = withBill(budget(), { name: 'Phone', amount: $(45), next: '2027-01-05' });
  b = e.settleBill(e.settleBill(b, 'Phone', { paid: '2027-01-05' }), 'Phone', { paid: '2027-01-06' });
  same(b.payments.map(p => e.canUnsettle(b, p)), [false, true]);
  same(e.unsettleBill(b, 'Phone:2027-01-05') === b, true);
  same(e.canUnsettle(e.removeItem(b, 'bills', 'Phone'), b.payments[1]), false);
});

test('Removing a bill returns what was set aside but keeps past payments', () => {
  const b = withBill(budget(), { name: 'Phone', amount: $(45), next: '2027-01-05' });
  same(safe(e.removeItem(b, 'bills', 'Phone'), '2027-01-02'), $(500));
  const paid = e.settleBill(b, 'Phone', { paid: '2027-01-05' });
  same(safe(e.removeItem(paid, 'bills', 'Phone'), '2027-01-05'), $(455));
});

test('Changing a bill keeps the 31st unless the date changes', () => {
  const bill = { id: 'a', name: 'Rent', amount: 100, repeat: 'month', next: '2027-02-28', day: 31, from: '2027-01-31' };
  same(e.editBill(bill, { ...bill, amount: 200 }).day, 31);
  const moved = e.editBill(bill, { ...bill, next: '2027-03-15' });
  same([moved.day, moved.from], [15, '2027-01-31']);
});

// ---------- Categories that hold money ----------

test('Held money is used first, and only the rest comes out of safe to spend', () => {
  const b = hold(budget(), 'health', 80);
  same(safe(b, '2027-01-02'), $(420));
  same(safe(spend(b, '2027-01-02', 30, 'health'), '2027-01-02'), $(420));
  same(safe(spend(b, '2027-01-02', 100, 'health'), '2027-01-02'), $(400));
});

test('Unused held money goes back to safe to spend on payday', () => {
  const b = spend(hold(budget(), 'health', 80), '2027-01-02', 30, 'health');
  same(safe(b, '2027-01-08'), $(500 - 30 + 1800 - 80));
});

test('A category set to keep its money builds it up', () => {
  const b = spend(hold(budget(), 'health', 80, true), '2027-01-02', 30, 'health');
  const s = e.summary(e.catchUp(b, '2027-01-08'), '2027-01-08');
  same([s.held[0].kept, s.held[0].left], [$(50), $(130)]);
  same(s.safe, $(420 + 1800 - 80));
});

test('Turning holding off gives kept money back, once', () => {
  const kept = e.catchUp(hold(budget(), 'health', 80, true), '2027-01-08');
  const off = hold(kept, 'health', 0);
  same(safe(off, '2027-01-08'), $(500 + 1800));
  same(safe(off, '2027-01-22'), $(500 + 3600));
});

test('Changing how much is held leaves closed pay periods alone', () => {
  const b = e.catchUp(hold(budget(), 'health', 80, true), '2027-01-08');
  const s = e.summary(hold(b, 'health', 10, true), '2027-01-08');
  same([s.held[0].kept, s.held[0].hold], [$(80), $(10)]);
});

test('Removing a category gives its money back and keeps its expenses', () => {
  const b = e.catchUp(spend(hold(budget(), 'health', 80, true), '2027-01-02', 30, 'health'), '2027-01-08');
  const gone = e.saveItem(b, 'categories', { ...b.categories[0], removed: true });
  const s = e.summary(gone, '2027-01-08');
  same([s.safe, s.held.length, e.activity(gone).length], [$(500 - 30 + 1800), 0, 1]);
  same(safe(gone, '2027-01-22'), $(500 - 30 + 3600));
  same(e.saveItem(gone, 'categories', { ...b.categories[0], removed: false }).categories[0].removed, false);
});

test('Holding money after spending covers what was already spent this pay period', () => {
  const b = spend(budget(), '2027-01-02', 30, 'health');
  same([safe(b, '2027-01-02'), safe(hold(b, 'health', 80), '2027-01-02')], [$(470), $(420)]);
});

// ---------- Savings ----------

test('Savings are divided between goals and the rest is general', () => {
  const b = budget({
    accounts: saving($(1000), $(200)),
    goals: [{ id: 'trip', name: 'Trip', target: $(1000), start: $(300), perPaycheck: $(80) }],
  });
  const s = e.savingsSummary(e.catchUp(b, '2027-01-22'));
  same([s.total, s.goals[0].saved, s.general, s.generalPerPaycheck], [1400, 460, 940, 120].map($));
  same(s.goals[0].progress, 0.46);
});

test('Removing a goal moves its money to general savings', () => {
  const b = e.catchUp(budget({
    accounts: saving($(300), $(100)),
    goals: [{ id: 'trip', name: 'Trip', target: null, start: $(300), perPaycheck: $(100) }],
  }), '2027-01-08');
  const s = e.savingsSummary({ ...b, goals: [{ ...b.goals[0], removed: true }] });
  same([s.total, s.general, s.goals.length], [$(400), $(400), 0]);
});

const withGoals = () => budget({
  accounts: saving($(300), 0),
  goals: ['trip', 'car'].map(id => ({ id, name: id, target: null, start: $(100), perPaycheck: 0 })),
});
const places = b => {
  const { total, general, goals } = e.savingsSummary(b);
  return [safe(b, '2027-01-02'), total, general, ...goals.map(g => g.saved)];
};
const move = (b, from, to, id = 'm') =>
  e.moveMoney(b, { id, date: '2027-01-02', amount: $(40), from, to, account: 'main' });

test('Money moves between safe to spend, general savings and goals', () => {
  const b = withGoals();
  same(places(b), [500, 300, 100, 100, 100].map($));
  same(places(move(b, 'safe', 'general')), [460, 340, 140, 100, 100].map($));
  same(places(move(b, 'safe', 'trip')), [460, 340, 100, 140, 100].map($));
  same(places(move(b, 'trip', 'safe')), [540, 260, 100, 60, 100].map($));
  same(places(move(b, 'trip', 'car')), [500, 300, 100, 60, 140].map($));
  same(places(move(b, 'general', 'car')), [500, 300, 60, 100, 140].map($));
  same(move(b, 'car', 'car') === b, true);
});

test('A repeated move counts once, and taking it back restores everything', () => {
  const b = withGoals();
  for (const [from, to] of [['safe', 'trip'], ['trip', 'car'], ['general', 'safe']]) {
    const once = move(b, from, to);
    same(move(once, from, to), once);
    same(e.undoMove(once, 'm'), b);
    same(e.moveList(once).map(m => [m.id, m.amount, m.from, m.to]), [['m', $(40), from, to]]);
  }
});

test('Matching the bank changes general savings only', () => {
  const b = withGoals();
  const match = (x, balance) => e.matchBank(x, { id: 'k', date: '2027-01-02', account: 'main', balance });
  same(places(match(b, $(304.12))), [500, 304.12, 104.12, 100, 100].map($));
  same(places(match(b, $(150))), [500, 150, -50, 100, 100].map($));
  same(match(b, $(300)) === b, true);
  same(match(match(b, $(310)), $(310)), match(b, $(310)));
  same(e.undoMove(match(b, $(310)), 'k'), b);
  same([310, 290].map(n => e.moveList(match(b, $(n)))[0]).map(m => [m.amount, m.from, m.to]),
    [[$(10), 'bank', 'general'], [$(10), 'general', 'bank']]);
});

test('Moving money to savings lowers safe to spend, but interest does not', () => {
  const b = budget({
    accounts: saving(0, 0),
    moves: [
      { id: 'a', date: '2027-01-02', amount: $(50), goal: null, account: 'main' },
      { id: 'b', date: '2027-01-03', amount: $(4), goal: null, account: 'main', outside: true },
    ],
  });
  same(safe(b, '2027-01-03'), $(450));
  same(e.savingsSummary(b).total, $(54));
});

const twoAccounts = () => budget({
  accounts: [...saving($(1000), $(150), 'main'), ...saving($(200), $(50), 'travel')],
  goals: [{ id: 'trip', name: 'Trip', target: null, start: $(1100), perPaycheck: $(180) }],
});
const balances = b => e.savingsSummary(b).accounts.map(a => a.balance);

test('Each account gets its own amount, and goals share all of them', () => {
  const b = e.catchUp(twoAccounts(), '2027-01-22');
  const s = e.savingsSummary(b);
  same([balances(b), s.total, s.perPaycheck], [[$(1300), $(300)], $(1600), $(200)]);
  same([s.goals[0].saved, s.general, s.generalPerPaycheck], [1460, 140, 20].map($));
  same(safe(b, '2027-01-22'), $(500 + 3600 - 400));
});

test('Matching one account to the bank leaves the others alone', () => {
  const b = twoAccounts();
  const matched = e.matchBank(b, { id: 'k', date: '2027-01-02', account: 'travel', balance: $(203.5) });
  same(balances(matched), [$(1000), $(203.5)]);
  same([safe(matched, '2027-01-02'), e.savingsSummary(matched).general], [$(500), $(103.5)]);
  same(e.moveList(matched)[0].account, 'travel');
  same(e.matchBank(b, { id: 'k', date: '2027-01-02', account: 'gone', balance: 1 }) === b, true);
});

test('Money goes into and out of the account that was picked', () => {
  const b = twoAccounts();
  const go = (from, to) => e.moveMoney(b, { id: 'm', date: '2027-01-02', amount: $(40), from, to, account: 'travel' });
  same(balances(go('safe', 'trip')), [$(1000), $(240)]);
  same(balances(go('trip', 'safe')), [$(1000), $(160)]);
  same(balances(go('trip', 'general')), [$(1000), $(200)]);
});

test('Removing an account stops counting its money and leaves the past alone', () => {
  const b = e.catchUp(twoAccounts(), '2027-01-08');
  const gone = e.saveItem(b, 'accounts', { ...b.accounts[1], removed: true });
  same([balances(gone), e.savingsSummary(gone).perPaycheck], [[$(1150)], $(150)]);
  same(safe(gone, '2027-01-08'), safe(b, '2027-01-08'));
  same(safe(gone, '2027-01-22') - safe(b, '2027-01-22'), $(50));
});

test('A budget from before accounts keeps every number', () => {
  const { accounts, ...rest } = budget();
  const old = {
    ...rest,
    savings: { opening: $(1000), perPaycheck: $(200) },
    periods: [
      { id: 'start', date: '2027-01-01', amount: $(500), saving: 0, split: {}, holds: null },
      { id: 'pay-2027-01-08', date: '2027-01-08', amount: $(1800), saving: $(200), split: { trip: $(80) }, holds: null },
    ],
    pay: { ...rest.pay, slot: '2027-01-22' },
    goals: [{ id: 'trip', name: 'Trip', target: null, start: $(300), perPaycheck: $(80) }],
    moves: [
      { id: 'a-in', move: 'a', date: '2027-01-09', amount: $(40), goal: 'trip', outside: false },
      { id: 'b-out', move: 'b', date: '2027-01-09', amount: $(-10), goal: 'trip', outside: true },
      { id: 'b-in', move: 'b', date: '2027-01-09', amount: $(10), goal: null, outside: true },
      { id: 'c', move: 'c', date: '2027-01-09', amount: $(5), goal: null, outside: true },
    ],
  };
  const b = e.upgrade(old);
  const s = e.savingsSummary(b);
  same([s.total, s.goals[0].saved, s.general, balances(b)[0]], [1245, 410, 835, 1245].map($));
  same([safe(b, '2027-01-09'), safe(b, '2027-01-22')], [$(2060), $(3660)]);
  same(e.upgrade(b) === b, true);
  const unused = { ...rest, savings: { opening: 0, perPaycheck: 0 }, periods: [{ ...rest.periods[0], saving: 0 }] };
  same(e.upgrade(unused), budget());
  same(e.upgrade(null), null);
});

// ---------- Income that varies ----------

const varying = (changes = {}) => ({
  ...e.startBudget({ today: '2027-01-10', onHand: $(500), categories: budget().categories }), ...changes,
});
const income = (b, date, amount) => e.saveItem(b, 'extras', { id: `i${date}`, date, amount: $(amount) });

test('When income varies, nothing arrives by itself', () => {
  const b = e.catchUp(varying({ accounts: saving(0, $(200)) }), '2027-03-05');
  same(b.periods.map(p => [p.date, p.amount, p.saving]),
    [['2027-01-10', $(500), {}], ['2027-02-01', 0, {}], ['2027-03-01', 0, {}]]);
  same(safe(b, '2027-03-05'), $(500));
  same(safe(income(b, '2027-03-05', 700), '2027-03-05'), $(1200));
  same(e.catchUp(b, '2027-03-05') === b, true);
});

test('When income varies, all of a bill is set aside once it is due within 30 days', () => {
  const b = withBill(varying(), { name: 'Rent', amount: $(300), next: '2027-02-12' });
  const at = day => [safe(b, day), e.setAside(e.catchUp(b, day), day), e.billList(b, day)[0].setAside, e.billList(b, day)[0].waits];
  same(at('2027-01-12'), [$(500), 0, 0, '2027-01-13']);
  same(at('2027-01-13'), [$(200), $(300), $(300), null]);
  // The one after it is due in 28 days by then.
  same(at('2027-02-12'), [$(-100), $(600), $(300), null]);
  const paid = e.settleBill(b, 'Rent', { paid: '2027-02-12' });
  same(safe(paid, '2027-02-12'), $(-100));
  same(safe(e.settleBill(b, 'Rent', { paid: '2027-02-12', skipped: true }), '2027-02-12'), $(200));
});

test('When income varies, late, weekly and early-paid bills count exactly once', () => {
  const late = withBill(varying(), { name: 'Tires', amount: $(200), next: '2027-01-11', repeat: 'once' });
  same(safe(late, '2027-03-20'), $(300));
  const weekly = withBill(varying(), { name: 'Class', amount: $(10), next: '2027-01-12', repeat: 'week' });
  same(safe(weekly, '2027-01-10'), $(500 - 50));
  const early = withBill(varying(), { name: 'Tax', amount: $(100), next: '2027-04-15', repeat: 'once' });
  same(safe(early, '2027-01-10'), $(500));
  same(safe(e.settleBill(early, 'Tax', { paid: '2027-01-10' }), '2027-01-10'), $(400));
  same(safe(e.settleBill(early, 'Tax', { paid: '2027-01-10' }), '2027-04-20'), $(400));
});

test('When income varies, the amount per day covers 30 days, and categories hold money monthly', () => {
  same([30, 1666], (s => [s.days, s.perDay])(e.summary(varying(), '2027-01-30')));
  const b = hold(varying(), 'health', 80);
  same(safe(spend(b, '2027-01-11', 30, 'health'), '2027-01-31'), $(420));
  same(safe(spend(b, '2027-01-11', 30, 'health'), '2027-02-01'), $(390));
});

test('Switching to income that varies and back keeps every cent', () => {
  let b = budget({
    accounts: saving($(1000), $(200)),
    goals: [{ id: 'trip', name: 'Trip', target: null, start: 0, perPaycheck: $(50) }],
  });
  b = e.catchUp(withBill(b, { name: 'Rent', amount: $(1400), next: '2027-02-05' }), '2027-01-22');
  const inHand = $(500 + 3600 - 400);
  same(safe(b, '2027-01-22'), inHand - $(1400));
  const v = e.makeVarying(b, '2027-01-22');
  same([v.accounts[0].perPaycheck, v.goals[0].perPaycheck, e.nextPayday(v)], [0, 0, '2027-02-01']);
  same(e.savingsSummary(v).total, e.savingsSummary(b).total);
  same(safe(v, '2027-01-22'), inHand - $(1400));
  same([e.startedWithMoney(v), e.startedWithMoney(e.catchUp(v, '2027-02-01'))], [true, false]);
  const back = e.makeRegular(e.catchUp(v, '2027-02-01'), { amount: $(1800), payday: '2027-02-05' });
  same(back.pay, { amount: $(1800), every: 'twoWeeks', slot: '2027-02-05', date: null, once: null });
  same(safe(back, '2027-02-01'), inHand - $(1400));
  same(safe(back, '2027-02-05'), inHand - $(1400) + $(1800) - $(700));
});

test('Changing to pesos multiplies everything, and changing back at the same rate restores it', () => {
  const b = { currency: 'USD', ...e.catchUp(withBill(budget({
    accounts: saving($(1000), $(200)),
    goals: [{ id: 'trip', name: 'Trip', target: $(800), start: $(100), perPaycheck: $(50) }],
  }), { name: 'Rent', amount: $(1400), next: '2027-02-05' }), '2027-01-22') };
  const pesos = e.changeCurrency(b, 'COP', 4000);
  same(pesos.currency, 'COP');
  same(safe(pesos, '2027-01-22'), safe(b, '2027-01-22') / 100 * 4000);
  same(e.savingsSummary(pesos).total, e.savingsSummary(b).total / 100 * 4000);
  same([pesos.pay.once, pesos.pay.date], [b.pay.once, b.pay.date]);
  same(e.changeCurrency(pesos, 'USD', 4000), b);
  // A second window asking for the same change does nothing.
  same(e.changeCurrency(pesos, 'COP', 4000), pesos);
});

test('Rounding never leaves a goal short or savings below zero', () => {
  for (let i = 1; i <= 400; i++) {
    const part = n => (i * 7919 * n) % 5003 + 1;
    const goals = ['a', 'b', 'c'].map((id, n) => ({
      id, name: id, target: part(n + 2), start: part(n + 2), perPaycheck: part(n + 5),
    }));
    const total = key => goals.reduce((sum, g) => sum + g[key], 0);
    const b = { ...budget({ goals, accounts: saving(total('start'), total('perPaycheck')) }), currency: 'COP' };
    const after = e.savingsSummary(e.changeCurrency(b, 'USD', 37));
    same([after.general >= 0, after.generalPerPaycheck >= 0, after.goals.every(g => g.progress === 1)], [true, true, true]);
    same(Math.abs(after.total - total('start') * 100 / 37) < 4, true);
  }
});

// The dates of the paychecks that arrive up to a day.
const arrivals = (b, until) => e.catchUp(b, until).periods.slice(1).map(p => p.date);
const paid = (every, payday) => e.makeRegular(budget(), { amount: $(1800), payday, every });

test('Paychecks on the 15th and 30th use the last day of February', () => {
  same(['2027-01-01', '2027-01-14', '2027-01-15', '2027-01-29', '2027-01-30', '2027-01-31', '2027-02-27',
    '2027-02-28', '2028-02-28', '2028-02-29', '2027-12-30'].map(e.nextHalf),
  ['2027-01-15', '2027-01-15', '2027-01-30', '2027-01-30', '2027-02-15', '2027-02-15', '2027-02-28',
    '2027-03-15', '2028-02-29', '2028-03-15', '2028-01-15']);
  same(arrivals(paid('halves', '2027-01-15'), '2027-04-01'),
    ['2027-01-15', '2027-01-30', '2027-02-15', '2027-02-28', '2027-03-15', '2027-03-30']);
});

test('Monthly paychecks keep their day, and the 31st uses the last day of short months', () => {
  same(arrivals(paid('month', '2027-01-05'), '2027-04-04'), ['2027-01-05', '2027-02-05', '2027-03-05']);
  same(arrivals(paid('month', '2027-01-31'), '2027-04-30'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
});

test('One early paycheck leaves the days after it alone', () => {
  const early = (every, payday, date) => e.changePaycheck(paid(every, payday), { amount: $(1800), date, only: true });
  same(arrivals(early('halves', '2027-01-30', '2027-01-29'), '2027-03-01'), ['2027-01-29', '2027-02-15', '2027-02-28']);
  same(arrivals(early('month', '2027-01-31', '2027-01-29'), '2027-04-01'), ['2027-01-29', '2027-02-28', '2027-03-31']);
});

test('Changing every paycheck from now on moves a monthly payday, but not the 15th and 30th', () => {
  const change = (b, date) => e.changePaycheck(b, { amount: $(2000), date, only: false });
  const halves = e.catchUp(change(paid('halves', '2027-01-15'), '2027-01-14'), '2027-01-30');
  same(halves.periods.slice(1).map(p => [p.date, p.amount]), [['2027-01-14', $(2000)], ['2027-01-30', $(2000)]]);
  same(arrivals(change(paid('month', '2027-01-15'), '2027-01-20'), '2027-03-01'), ['2027-01-20', '2027-02-20']);
  same(arrivals(change(paid('month', '2027-01-31'), '2027-01-31'), '2027-04-01'), ['2027-01-31', '2027-02-28', '2027-03-31']);
});

test('A bill is split across the 15th and 30th, and a monthly paycheck covers all of it', () => {
  const rent = b => withBill(b, { name: 'Rent', amount: $(1400), next: '2027-02-05' });
  const from = b => ({ ...b, bills: b.bills.map(x => ({ ...x, from: '2027-01-15' })) });
  const halves = from(rent(paid('halves', '2027-01-15')));
  same(['2027-01-14', '2027-01-15', '2027-01-30'].map(day => safe(halves, day)),
    [$(500), $(500 + 1800 - 700), $(500 + 3600 - 1400)]);
  same(safe(from(rent(paid('month', '2027-01-15'))), '2027-01-15'), $(500 + 1800 - 1400));
});

test('Pay periods never share an id, even when a payday moves back', () => {
  let b = e.catchUp(e.changePaycheck(budget(), { amount: $(1800), date: '2027-01-07', only: true }), '2027-01-07');
  b = e.catchUp(e.changePaycheck(b, { amount: $(1800), date: '2027-01-08', only: false }), '2027-01-08');
  b = e.catchUp(e.makeVarying(b, '2027-01-08'), '2027-02-01');
  b = e.catchUp(e.makeRegular(b, { amount: $(1), payday: '2027-02-02' }), '2027-03-20');
  same(new Set(b.periods.map(p => p.id)).size, b.periods.length);
});

// ---------- Wealth ----------

const wealth = (...checkIns) => budget({
  holdings: ['ira', 'fund'].map(id => ({ id, name: id, kind: 'investing', removed: false }))
    .concat({ id: 'loan', name: 'loan', kind: 'owed', removed: false }),
  checkIns: checkIns.map(([id, amounts]) => ({ id, amounts })),
});

test('Wealth is what is owned minus what is owed, compared with the month before', () => {
  const [first, second] = e.wealthMonths(wealth(
    ['2027-01', { ira: $(9500), fund: $(3000), loan: $(2000) }],
    ['2026-12', { ira: $(9000), fund: $(3000), loan: $(2000) }]));
  same([first.id, first.total, first.before], ['2026-12', $(10000), null]);
  same([second.total, second.change, second.part, second.before], [$(10500), $(500), 0.05, '2026-12']);
  same(e.wealthMonths(budget()), []);
});

test('A skipped month compares with the last one filled in', () => {
  const months = e.wealthMonths(wealth(['2026-10', { ira: 100 }], ['2027-01', { ira: 50 }]));
  same([months[1].before, months[1].change, months[1].part], ['2026-10', -50, -0.5]);
});

test('There is no percentage from zero or from owing more than is owned', () => {
  const part = before => e.wealthMonths(wealth(['2026-12', before], ['2027-01', { ira: 100 }]))[1].part;
  same([part({ ira: 0 }), part({ loan: 500 })], [null, null]);
});

test('Accounts that only one month counts are pointed out', () => {
  const [, month] = e.wealthMonths(wealth(['2026-12', { ira: 1, loan: 1 }], ['2027-01', { ira: 1, fund: 5 }]));
  same([month.added, month.gone], [['fund'], ['loan']]);
});

test('The month to fill in is the one ending nearest, with a reminder around its end', () => {
  same(['2027-01-15', '2027-01-16', '2027-01-31'].map(e.wealthMonth), ['2026-12', '2027-01', '2027-01']);
  const due = (b, days) => days.map(day => e.wealthDue(b, day));
  const b = wealth(['2026-12', { ira: 1 }]);
  same(due(b, ['2027-01-03', '2027-01-30', '2027-01-31', '2027-02-07', '2027-02-08']),
    [null, null, '2027-01', '2027-01', null]);
  same(due(wealth(), ['2027-01-31']), [null]);
});

test('Wealth never changes savings or safe to spend', () => {
  const plain = budget({ accounts: saving($(1000), $(200)) });
  const more = { ...plain, checkIns: [{ id: '2027-01', amounts: { main: $(5000) } }] };
  same(safe(more, '2027-01-25'), safe(plain, '2027-01-25'));
  same(e.savingsSummary(more), e.savingsSummary(plain));
});

test('A budget from before wealth gets an empty one, and an upgraded one stays as it is', () => {
  const { holdings, checkIns, ...old } = budget({ accounts: saving($(1000), $(200)) });
  same(e.upgrade(old), { ...old, holdings: [], checkIns: [] });
  const now = wealth(['2027-01', { ira: 1 }]);
  same(e.upgrade(now) === now, true);
});

// ---------- Backup ----------

test('A first backup is asked for a week after setup', () => {
  same(['2027-01-01', '2027-01-07', '2027-01-08', '2027-03-15'].map(day => e.backupDue(budget(), day)),
    [false, false, true, true]);
});

test('A backup is asked for from the last day of each month until one is saved', () => {
  const due = (backedUp, days) => days.map(day => e.backupDue(budget({ backedUp }), day));
  same(due('2027-01-10', ['2027-01-10', '2027-01-30', '2027-01-31', '2027-02-20']), [false, false, true, true]);
  same(due('2027-01-31', ['2027-01-31', '2027-02-01', '2027-02-27', '2027-02-28']), [false, false, false, true]);
  same(due('2027-12-31', ['2028-01-01', '2028-02-28', '2028-02-29']), [false, true, true]);
});

test('Balances to fill in come before the backup, so they are in it', () => {
  const b = { ...wealth(['2026-12', { ira: 1 }]), backedUp: '2026-12-31' };
  same(['2027-01-30', '2027-01-31', '2027-02-07', '2027-02-08'].map(day => e.backupDue(b, day)),
    [false, false, false, true]);
  const filled = { ...b, checkIns: [...b.checkIns, { id: '2027-01', amounts: { ira: 2 } }] };
  same(e.backupDue(filled, '2027-01-31'), true);
});

// ---------- Nothing goes missing ----------

for (const mode of ['regular', 'halves', 'month', 'varying', 'switching']) test(`Every cent is accounted for across 300 made-up budgets, ${mode} income`, () => {
  let seed = 7;
  const random = max => { seed = (seed * 16807) % 2147483647; return seed % max; };
  const repeats = Object.keys(e.REPEATS);

  for (let run = 0; run < 300; run++) {
    let b = budget({ accounts: [...saving(0, random(30000)), ...saving(0, random(9000), 'travel')] });
    let day = '2027-01-01';
    if (mode === 'varying') b = e.makeVarying(b, day);
    if (e.PAY_EVERY.includes(mode)) b = e.makeRegular(b, { amount: random(200000), payday: '2027-01-15', every: mode });
    for (let step = 0; step < 40; step++) {
      day = addDays(day, random(6));
      b = e.catchUp(b, day);
      if (mode === 'switching' && random(8) === 0) {
        const every = [...e.PAY_EVERY, null][random(4)];
        b = every ? e.makeRegular(b, { amount: random(200000), payday: addDays(day, 1 + random(14)), every })
          : e.makeVarying(b, day);
      }
      const action = random(7);
      if (action === 6 && b.payments.length) b = e.unsettleBill(b, b.payments.at(-1).id);
      if (action === 0) b = spend(b, day, random(9000) / 100, random(2) ? 'fun' : 'health');
      if (action === 1) b = hold(b, 'health', random(3) * 40, random(2) === 1);
      if (action === 2 && b.bills.length < 5) {
        b = { ...b, bills: [...b.bills, e.newBill(b, {
          id: `b${step}`, name: `b${step}`, amount: random(150000), repeat: repeats[random(repeats.length)],
          next: addDays(day, random(60)),
        })] };
      }
      if (action === 3 && b.bills.length) {
        b = e.settleBill(b, b.bills[random(b.bills.length)].id,
          { paid: day, amount: random(150000), skipped: random(5) === 0 });
      }
      if (action === 4) b = { ...b, extras: [...b.extras, { id: `x${step}`, date: day, amount: random(20000) }] };
      if (action === 5) {
        const [from, to] = [0, 0].map(() => ['safe', 'general', 'trip'][random(3)]);
        b = e.moveMoney(b, { id: `m${step}`, date: day, amount: 1 + random(9000), from, to,
          account: ['main', 'travel'][random(2)] });
      }

      const total = (list, pick = x => x.amount) => list.reduce((t, x) => t + pick(x), 0);
      const s = e.summary(b, day);
      const inBank = total(b.periods) + total(b.extras) - total(b.purchases) - total(b.payments)
        - total(b.periods, p => total(Object.values(p.saving), x => x)) - total(b.moves);
      const planned = s.safe + e.setAside(b, day) + total(s.held, h => h.left);
      if (planned !== inBank) throw new Error(`Run ${run}, step ${step}: ${planned} is not ${inBank}`);
      const saved = total(b.periods, p => total(Object.values(p.saving), x => x)) + total(b.moves);
      if (e.savingsSummary(b).total !== saved) throw new Error(`Run ${run}, step ${step}: savings are not ${saved}`);
    }
  }
});
