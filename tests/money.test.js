import { money, parseMoney, plainMoney, wholeDollars } from '../app/js/money.js';
import { longDate } from '../app/js/dates.js';
import { same, test } from './check.js';

test('Amounts can be typed the usual ways', () => {
  const typed = ['1800', '1,800', '$1,800.50', ' 45.5 ', '.99', '0', '12.'];
  same(typed.map(parseMoney), [180000, 180000, 180050, 4550, 99, 0, 1200]);
});

test('Anything that is not a clear amount is refused', () => {
  for (const text of ['', '$', '.', '-5', 'abc', '1,80', '1.234', '1 800', '12.50.1', '2000000']) {
    same(parseMoney(text), null);
  }
});

test('Amounts show cents only when there are some', () => {
  same([180000, 4550, -1234, 0].map(money), ['$1,800', '$45.50', '−$12.34', '$0']);
  same([180000, 4550].map(plainMoney), ['1800', '45.50']);
});

test('The big number is rounded down', () => {
  same([79999, 80000].map(wholeDollars), ['$799', '$800']);
});

test('Dates read naturally', () => same(longDate('2027-01-08'), 'Friday, Jan 8'));
