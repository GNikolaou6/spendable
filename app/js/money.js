// Amounts are whole numbers everywhere except on screen: cents for dollars, and pesos for
// Colombian pesos, which are used without cents. The budget says which one it's in.

import { t } from './language.js';

// `one` is how many make one dollar or one peso.
export const CURRENCIES = {
  USD: { name: t`US dollars`, one: 100, largest: 100_000_000, holds: 8000, typed: ['1,250', '45.50'] },
  COP: { name: t`Colombian pesos`, one: 1, largest: 10_000_000_000, holds: 80_000, typed: ['1.250.000', '80.000'] },
};

let currency = 'USD';

// Returns whether that changed anything.
export function useCurrency(id = 'USD') {
  const changed = id !== currency;
  currency = id;
  return changed;
}

export const currencyNow = () => currency;

// Pesos are written the other way around: 1.250.000 and 5,6%.
const written = (text, id = currency) =>
  (id === 'COP' ? text.replace(/[.,]/g, mark => (mark === '.' ? ',' : '.')) : text);

function parsePesos(clean) {
  // Banks show cents after the thousands. They're rounded.
  const [, whole, cents = '0'] = /^(\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+)$/.exec(clean)
    ?? /^(\d{1,3}(?:\.\d{3})+),(\d{1,2})$/.exec(clean)
    ?? /^(\d{1,3}(?:,\d{3})+)\.(\d{1,2})$/.exec(clean) ?? [];
  return whole ? Math.round(Number(`${whole.replace(/[.,]/g, '')}.${cents}`)) : null;
}

function parseDollars(clean) {
  if (!/^(\d+|\d{1,3}(,\d{3})+)?(\.\d{0,2})?$/.test(clean) || !/\d/.test(clean)) return null;
  const [dollars, cents = ''] = clean.replaceAll(',', '').split('.');
  return Number(dollars || 0) * 100 + Number(cents.padEnd(2, '0'));
}

// '1,800.50' becomes 180050 in dollars, and '1.800.000' becomes 1800000 in pesos. Anything
// that isn't a plain amount becomes null. `times` allows larger ones.
export function parseMoney(text, { times = 1, id = currency } = {}) {
  const clean = text.trim().replace(/^\$\s*/, '');
  const amount = id === 'COP' ? parsePesos(clean) : parseDollars(clean);
  return amount !== null && amount <= CURRENCIES[id].largest * times ? amount : null;
}

// Shows cents only when there are some.
export function money(amount, id = currency) {
  const { one } = CURRENCIES[id];
  const size = Math.abs(amount);
  const text = (size / one).toLocaleString('en-US', {
    minimumFractionDigits: size % one ? 2 : 0, maximumFractionDigits: 2,
  });
  return `${amount < 0 ? '−' : ''}$${written(text, id)}`;
}

// Without cents, rounded down, so it never promises more than there is.
export function wholeMoney(amount) {
  const { one } = CURRENCIES[currency];
  return money(Math.floor(amount / one) * one);
}

// 0.0241 becomes '2.4%'. Whether it's up or down is said in words.
export const percent = part => (Math.abs(part) < 0.0005 ? t`less than ${written('0.1%')}`
  : written(Math.abs(part).toLocaleString('en-US', { style: 'percent', maximumFractionDigits: 1 })));

const grouped = digits => digits.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+$)/g, '.');

// For filling in a form again.
export const plainMoney = (amount, id = currency) => (id === 'COP' ? grouped(String(amount))
  : (amount / 100).toFixed(amount % 100 ? 2 : 0));

// Adds the dots to pesos while they're typed, because the zeros are hard to count.
// `caret` is where the cursor is, and stays after the same digit.
export function dotted(text, caret) {
  if (!/^\d[\d.]*$/.test(text)) return null;
  const after = text.slice(caret).replaceAll('.', '').length;
  const result = grouped(text.replaceAll('.', ''));
  let place = result.length;
  for (let passed = 0; passed < after && place > 0;) if (result[--place] !== '.') passed++;
  if (after && result[place - 1] === '.') place--;
  return { text: result, caret: place };
}
