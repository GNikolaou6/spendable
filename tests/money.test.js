import { money, parseMoney, percent, plainMoney, wholeDollars } from '../app/js/money.js';
import { addMonthsTo, longDate, monthName } from '../app/js/dates.js';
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

test('Percentages have one decimal and never look like nothing', () => {
  same([0.0241, -0.0241, 0.1, 12.5, 0.0005, 0.0004].map(percent),
    ['2.4%', '2.4%', '10%', '1,250%', '0.1%', 'less than 0.1%']);
});

test('Larger balances are allowed only where they make sense', () => {
  same([parseMoney('1,000,000.01'), parseMoney('2,500,000', { largest: 1e10 })], [null, 250000000]);
});

test('Months read naturally and cross the year', () => {
  same([monthName('2027-01'), addMonthsTo('2027-01', -1), addMonthsTo('2026-12', 1)],
    ['January 2027', '2026-12', '2027-01']);
});

test('The big number is rounded down', () => {
  same([79999, 80000].map(wholeDollars), ['$799', '$800']);
});

test('Dates read naturally', () => same(longDate('2027-01-08'), 'Friday, Jan 8'));
