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
  b = { ...b, savings: { opening: 30000, perPaycheck: 20000 } };
  b = e.saveItem(b, 'goals', { id: 'trip', name: 'Trip', target: 100000, start: 5000, perPaycheck: 5000 });
  b = e.saveItem(b, 'bills', e.newBill(b, { id: 'rent', name: 'Rent', amount: 140000, repeat: 'month', next: '2027-01-31' }));
  b = e.saveItem(b, 'bills', e.newBill(b, { id: 'fee', name: 'Fee', amount: 1000, repeat: 'once', next: '2027-01-05' }));
  b = e.settleBill(b, 'fee', { paid: '2027-01-04' });
  b = e.saveItem(b, 'purchases', { id: 'p1', date: '2027-01-02', amount: 1250, category: 'health' });
  b = e.saveItem(b, 'purchases', { id: 'p2', date: '2027-01-02', amount: 999, category: 'old' });
  b = e.saveItem(b, 'extras', { id: 'x1', date: '2027-01-03', amount: 6000 });
  b = e.catchUp(b, DAY);
  b = e.moveMoney(b, { id: 'm1', date: DAY, amount: 4000, from: 'safe', to: 'trip' });
  b = e.matchBank(b, { id: 'm2', date: DAY, total: 90000 });
  return e.changePaycheck(b, { amount: 170000, date: '2027-02-04', only: true });
}

const text = change => {
  const file = JSON.parse(makeBackup(full(), DAY));
  change?.(file);
  return JSON.stringify(file);
};
const refused = change => 'problem' in readBackup(text(change));

test('A backup restores exactly', () => {
  same(readBackup(makeBackup(full(), DAY)), { budget: full(), saved: DAY });
});

test('Other files and cut-off backups are refused', () => {
  const whole = text();
  for (const bad of ['', 'hello', '[]', 'null', '{}', '{"app":"other"}', whole.slice(0, -1), whole.slice(0, 200)]) {
    same('problem' in readBackup(bad), true);
  }
  same(readBackup(text(f => { f.version = 2; })).problem.includes('newer'), true);
});

test('A backup whose parts do not agree is refused', () => {
  same(refused(), false);
  same(refused(f => { f.budget.purchases[0].category = 'gone'; }), true);
  same(refused(f => { f.budget.moves[0].goal = 'gone'; }), true);
  same(refused(f => { f.budget.periods = []; }), true);
  same(refused(f => { f.budget.periods.reverse(); }), true);
  same(refused(f => { f.budget.categories.forEach(c => { c.removed = true; }); }), true);
  same(refused(f => { f.budget.bills.push(f.budget.bills[0]); }), true);
});

// Changes every single value in the file, one at a time, to something wrong.
test('Any one damaged value is refused, or the app still works with it', () => {
  const places = [];
  const walk = (node, path) => {
    for (const key of Object.keys(node)) {
      places.push([...path, key]);
      if (node[key] && typeof node[key] === 'object') walk(node[key], [...path, key]);
    }
  };
  walk(JSON.parse(text()), []);
  let count = 0;
  for (const path of places) {
    for (const bad of [undefined, null, 'x', '', -1, 1.5, 1e300, true, {}, [], '2027-02-30', '1000-01-01']) {
      const read = readBackup(text(file => {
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
      const numbers = [s.safe, s.perDay, s.spent, e.setAside(b), saved.total, saved.general,
        ...saved.goals.map(g => g.saved), ...s.held.map(x => x.left), ...e.moveList(b).map(m => m.amount)];
      if (!numbers.every(Number.isSafeInteger)) {
        throw new Error(`${path.join('.')} = ${JSON.stringify(bad)} was accepted and gives ${numbers}`);
      }
    }
  }
  same(count > places.length * 6, true);
});
