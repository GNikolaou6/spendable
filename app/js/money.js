// Amounts are whole cents everywhere except on screen.

import { t } from './language.js';

const LARGEST = 100_000_000;

// '1,800.50' becomes 180050. Anything that isn't a plain amount becomes null.
export function parseMoney(text, { largest = LARGEST } = {}) {
  const clean = text.trim().replace(/^\$\s*/, '');
  if (!/^(\d+|\d{1,3}(,\d{3})+)?(\.\d{0,2})?$/.test(clean) || !/\d/.test(clean)) return null;
  const [dollars, cents = ''] = clean.replaceAll(',', '').split('.');
  const amount = Number(dollars || 0) * 100 + Number(cents.padEnd(2, '0'));
  return amount <= largest ? amount : null;
}

// Shows cents only when there are some.
export function money(amount) {
  const size = Math.abs(amount);
  const text = (size / 100).toLocaleString('en-US', {
    minimumFractionDigits: size % 100 ? 2 : 0, maximumFractionDigits: 2,
  });
  return `${amount < 0 ? '−' : ''}$${text}`;
}

// Rounded down, so it never promises more than there is.
export const wholeDollars = amount => money(Math.floor(amount / 100) * 100);

// 0.0241 becomes '2.4%'. Whether it's up or down is said in words.
export const percent = part => (Math.abs(part) < 0.0005 ? t`less than 0.1%`
  : Math.abs(part).toLocaleString('en-US', { style: 'percent', maximumFractionDigits: 1 }));

// For filling in a form again.
export const plainMoney = amount => (amount / 100).toFixed(amount % 100 ? 2 : 0);
