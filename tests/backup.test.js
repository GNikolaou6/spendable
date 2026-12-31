import { makeBackup, readBackup } from '../app/js/backup.js';
import * as e from '../app/js/engine.js';
import { same, test } from './check.js';

const DAY = '2027-01-25';

// A budget that uses every part of the app.
function full() {
  let b = e.startBudget({
    today: '2027-01-01', onHand: 50000, payAmount: 180000, payday: '2027-01-08',
    categories: [
      { id: 'health', name: 'Health', hold: 8000, keep: true },
      { id: 'fun', name: 'Fun', hold: 0, keep: false },
      { id: 'old', name: 'Old', hold: 0, keep: false, removed: true },
    ],
  });
  b = e.saveItem(b, 'accounts', { id: 'main', name: 'Main', opening: 30000, perPaycheck: 15000, removed: false });
  b = e.saveItem(b, 'accounts', { id: 'travel', name: 'Travel', opening: 0, perPaycheck: 5000, removed: false });
  b = e.saveItem(b, 'goals', { id: 'trip', name: 'Trip', target: 100000, start: 5000, perPaycheck: 5000 });
  b = e.saveItem(b, 'bills', e.newBill(b, { id: 'rent', name: 'Rent', amount: 140000, repeat: 'month', next: '2027-01-31' }));
  b = e.saveItem(b, 'bills', e.newBill(b, { id: 'fee', name: 'Fee', amount: 1000, repeat: 'once', next: '2027-01-05' }));
  b = e.settleBill(b, 'fee', { paid: '2027-01-04' });
  b = e.saveItem(b, 'purchases', { id: 'p1', date: '2027-01-02', amount: 1250, category: 'health' });
  b = e.saveItem(b, 'purchases', { id: 'p2', date: '2027-01-02', amount: 999, category: 'old' });
  b = e.saveItem(b, 'extras', { id: 'x1', date: '2027-01-03', amount: 6000 });
  b = e.catchUp(b, DAY);
  b = e.moveMoney(b, { id: 'm1', date: DAY, amount: 4000, from: 'safe', to: 'trip', account: 'travel' });
  b = e.moveMoney(b, { id: 'm3', date: DAY, amount: 500, from: 'trip', to: 'general' });
  b = e.matchBank(b, { id: 'm2', date: DAY, account: 'main', balance: 80000 });
  b = e.saveItem(b, 'holdings', { id: 'ira', name: 'IRA', kind: 'retirement', removed: false });
  b = e.saveItem(b, 'holdings', { id: 'card', name: 'Card', kind: 'owed', removed: true });
  b = e.saveItem(b, 'checkIns', { id: '2026-12', amounts: { main: 60000, ira: 900000, card: 20000 } });
  b = e.saveItem(b, 'checkIns', { id: '2027-01', amounts: { main: 80000, ira: 910000 } });
  return e.changePaycheck(b, { amount: 170000, date: '2027-02-04', only: true });
}

const text = change => {
  const file = JSON.parse(makeBackup(full(), DAY));
  change?.(file);
  return JSON.stringify(file);
};
// The same kind of file from the first version, which had one savings total.
const oldText = change => {
  const { accounts, holdings, checkIns, ...budget } = full();
  const file = { app: 'spendable', version: 1, saved: DAY, budget: {
    ...budget,
    savings: { opening: 30000, perPaycheck: 20000 },
    periods: budget.periods.map(p => ({ ...p, saving: p.id === 'start' ? 0 : 20000 })),
    moves: budget.moves.map(({ account, ...move }) => move),
  } };
  change?.(file);
  return JSON.stringify(file);
};
// And from the second version, which had no wealth.
const middleText = change => {
  const { holdings, checkIns, ...budget } = full();
  const file = { app: 'spendable', version: 2, saved: DAY, budget };
  change?.(file);
  return JSON.stringify(file);
};
// The same budget after its income started to vary.
const varying = () => e.saveItem(
  e.catchUp(e.makeVarying(full(), DAY), '2027-02-03'), 'extras', { id: 'i1', date: '2027-02-02', amount: 90000 });
const varyingText = change => {
  const file = JSON.parse(makeBackup(varying(), '2027-02-03'));
  change?.(file);
  return JSON.stringify(file);
};
// And paid once a month.
const monthlyText = change => {
  const paid = e.makeRegular(full(), { amount: 300000, payday: '2027-01-31', every: 'month' });
  const file = JSON.parse(makeBackup(paid, DAY));
  change?.(file);
  return JSON.stringify(file);
};
const refused = change => 'problem' in readBackup(text(change));

test('A backup restores exactly', () => {
  same(readBackup(makeBackup(full(), DAY)), { budget: full(), saved: DAY });
  same(readBackup(varyingText()).budget, varying());
});

test('A backup from before income could vary restores exactly', () => {
  same(readBackup(text(f => { f.version = 3; })).budget, full());
});

test('A backup keeps its currency, and one from before there was a choice is in dollars', () => {
  const pesos = e.changeCurrency(full(), 'COP', 4012);
  same(readBackup(makeBackup(pesos, DAY)).budget, pesos);
  const { currency, ...before } = full();
  const old = readBackup(text(f => { f.version = 4; f.budget = before; })).budget;
  same([old.currency, old], [undefined, before]);
  same(e.changeCurrency(old, 'COP', 4012), pesos);
  same(refused(f => { f.budget.currency = 'EUR'; }), true);
});

test('A backup keeps when paychecks come, and one from before there was a choice keeps two weeks', () => {
  same(readBackup(monthlyText()).budget.pay, { amount: 300000, every: 'month', day: 31, slot: '2027-01-31', date: null, once: null });
  const old = readBackup(text(f => { f.version = 5; delete f.budget.pay.every; })).budget;
  const dates = b => e.catchUp(b, '2027-04-01').periods.map(p => p.date);
  same(dates(old), dates(full()));
  same(refused(f => { f.budget.pay.every = 'daily'; }), true);
});

test('Any budget can change currency, at any rate, and still be backed up', () => {
  for (const make of [full, varying]) {
    for (const rate of [1, 3, 3999, 4012, 9999]) {
      const there = e.changeCurrency(make(), 'COP', rate);
      const back = e.changeCurrency(there, 'USD', rate);
      const small = e.changeCurrency({ ...make(), currency: 'COP' }, 'USD', rate);
      for (const b of [there, back, small]) {
        same(readBackup(makeBackup(b, DAY)).problem, undefined);
        same(e.savingsSummary(b).general >= 0, true);
        same(e.savingsSummary(b).generalPerPaycheck >= 0, true);
      }
    }
  }
});

test('An older backup where two pay periods share an id is repaired', () => {
  const twice = version => readBackup(text(f => {
    f.version = version;
    f.budget.periods[2].id = f.budget.periods[1].id;
  }));
  same(e.summary(twice(3).budget, DAY), e.summary(full(), DAY));
  same(readBackup(makeBackup(twice(3).budget, DAY)).problem, undefined);
  same('problem' in twice(6), true);
});

test('Other files and cut-off backups are refused', () => {
  const whole = text();
  for (const bad of ['', 'hello', '[]', 'null', '{}', '{"app":"other"}', whole.slice(0, -1), whole.slice(0, 200)]) {
    same('problem' in readBackup(bad), true);
  }
  const problem = change => readBackup(text(change)).problem;
  same(problem(f => { f.version = 7; }) === problem(f => { f.version = 0; }), false);
  same(problem(f => { f.version = 7; }) === problem(f => { f.version = 500; }), true);
});

test('A backup whose parts do not agree is refused', () => {
  same(refused(), false);
  same(refused(f => { f.budget.purchases[0].category = 'gone'; }), true);
  same(refused(f => { f.budget.moves[0].goal = 'gone'; }), true);
  same(refused(f => { f.budget.moves[0].account = 'gone'; }), true);
  same(refused(f => { f.budget.moves[0].account = null; }), true);
  same(refused(f => { f.budget.periods[1].saving = { gone: 1 }; }), true);
  same(refused(f => { f.budget.checkIns[0].amounts.gone = 1; }), true);
  same(refused(f => { f.budget.checkIns[0].id = '2027-13'; }), true);
  same(refused(f => { f.budget.holdings[0].id = 'main'; f.budget.checkIns = []; }), true);
  same(refused(f => { f.budget.periods = []; }), true);
  same(refused(f => { f.budget.periods.reverse(); }), true);
  same(refused(f => { f.budget.categories.forEach(c => { c.removed = true; }); }), true);
  same(refused(f => { f.budget.bills.push(f.budget.bills[0]); }), true);
});

test('A backup from before accounts restores with the same totals', () => {
  const { budget: old } = readBackup(oldText());
  const [then, now] = [old, full()].map(b => e.savingsSummary(b));
  same([then.total, then.general, then.goals[0].saved], [now.total, now.general, now.goals[0].saved]);
  same(e.summary(old, DAY).safe, e.summary(full(), DAY).safe);
  same(old.accounts.length, 1);
});

test('A backup from before wealth restores with everything else the same', () => {
  same(readBackup(middleText()).budget, { ...full(), holdings: [], checkIns: [] });
});

// Changes every single value in the file, one at a time, to something wrong.
for (const [kind, make] of [['', text], [' from before accounts', oldText], [' from before wealth', middleText],
  [' with income that varies', varyingText], [' with a monthly paycheck', monthlyText]]) test(`Any one damaged value in a backup${kind} is refused, or the app still works with it`, () => {
  const places = [];
  const walk = (node, path) => {
    for (const key of Object.keys(node)) {
      places.push([...path, key]);
      if (node[key] && typeof node[key] === 'object') walk(node[key], [...path, key]);
    }
  };
  walk(JSON.parse(make()), []);
  let count = 0;
  for (const path of places) {
    for (const bad of [undefined, null, 'x', '', -1, 1.5, 1e300, true, {}, [], '2027-02-30', '1000-01-01']) {
      const read = readBackup(make(file => {
        const parent = path.slice(0, -1).reduce((node, key) => node[key], file);
        parent[path.at(-1)] = bad;
      }));
      if (read.problem) {
        count++;
        continue;
      }
      const b = e.catchUp(read.budget, DAY);
      const s = e.summary(b, DAY);
      const saved = e.savingsSummary(b);
      const numbers = [s.safe, s.perDay, s.spent, e.setAside(b, DAY), saved.total, saved.general,
        ...saved.accounts.map(a => a.balance),
        ...e.wealthMonths(b).flatMap(m => [m.total, m.change]),
        ...saved.goals.map(g => g.saved), ...s.held.map(x => x.left), ...e.moveList(b).map(m => m.amount)];
      if (!numbers.every(Number.isSafeInteger)) {
        throw new Error(`${path.join('.')} = ${JSON.stringify(bad)} was accepted and gives ${numbers}`);
      }
    }
  }
  same(count > places.length * 6, true);
});
