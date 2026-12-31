import { dotted, money, parseMoney, percent, plainMoney, useCurrency, wholeMoney } from '../app/js/money.js';
import { addMonthsTo, longDate, monthName } from '../app/js/dates.js';
import { same, test } from './check.js';

test('Amounts can be typed the usual ways', () => {
  const typed = ['1800', '1,800', '$1,800.50', ' 45.5 ', '.99', '0', '12.'];
  same(typed.map(text => parseMoney(text)), [180000, 180000, 180050, 4550, 99, 0, 1200]);
});

test('Anything that is not a clear amount is refused', () => {
  for (const text of ['', '$', '.', '-5', 'abc', '1,80', '1.234', '1 800', '12.50.1', '2000000']) {
    same(parseMoney(text), null);
  }
});

test('Amounts show cents only when there are some', () => {
  same([180000, 4550, -1234, 0].map(amount => money(amount)), ['$1,800', '$45.50', '−$12.34', '$0']);
  same([180000, 4550].map(amount => plainMoney(amount)), ['1800', '45.50']);
});

test('Percentages have one decimal and never look like nothing', () => {
  same([0.0241, -0.0241, 0.1, 12.5, 0.0005, 0.0004].map(percent),
    ['2.4%', '2.4%', '10%', '1,250%', '0.1%', 'less than 0.1%']);
});

test('Larger balances are allowed only where they make sense', () => {
  same([parseMoney('1,000,000.01'), parseMoney('2,500,000', { times: 100 })], [null, 250000000]);
});

test('Months read naturally and cross the year', () => {
  same([monthName('2027-01'), addMonthsTo('2027-01', -1), addMonthsTo('2026-12', 1)],
    ['January 2027', '2026-12', '2027-01']);
});

test('The big number is rounded down', () => {
  same([79999, 80000].map(wholeMoney), ['$799', '$800']);
});

const inPesos = run => {
  useCurrency('COP');
  try {
    run();
  } finally {
    useCurrency('USD');
  }
};

test('Pesos can be typed with dots, commas, neither, or the cents a bank shows', () => inPesos(() => {
  const typed = ['1250000', '1.250.000', '$ 1.250.000', '1,250,000', '1.250.000,00', '1,250,000.60', '80.000', '0'];
  same(typed.map(text => parseMoney(text)),
    [1250000, 1250000, 1250000, 1250000, 1250000, 1250001, 80000, 0]);
  for (const text of ['', '$', '45.50', '45,50', '1.25', '1.2500', '1.250,000', '1250000,50', '-5', '20.000.000.000']) {
    same([text, parseMoney(text)], [text, null]);
  }
}));

test('Pesos show dots and no cents', () => inPesos(() => {
  same([1250000, -80000, 999, 0].map(amount => money(amount)), ['$1.250.000', '−$80.000', '$999', '$0']);
  same([1250000, 0].map(amount => plainMoney(amount)), ['1.250.000', '0']);
  same([wholeMoney(41666), percent(0.0564), percent(12.5), percent(0.0001)], ['$41.666', '5,6%', '1.250%', 'less than 0,1%']);
}));

test('Dots appear while pesos are typed, and the cursor stays by the same digit', () => {
  let now = { text: '', caret: 0 };
  for (const key of '1250000') now = dotted(now.text + key, now.text.length + 1);
  same(now, { text: '1.250.000', caret: 9 });
  same(dotted('1.250.00', 8), { text: '125.000', caret: 7 });
  same(dotted('19.250.000', 2), { text: '19.250.000', caret: 2 });
  same(dotted('1250.000', 1), { text: '1.250.000', caret: 1 });
  same([dotted('1,250', 5), dotted('', 0)], [null, null]);
});

test('Dates read naturally', () => same(longDate('2027-01-08'), 'Friday, Jan 8'));
