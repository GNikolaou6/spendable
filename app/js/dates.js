import { locale } from './language.js';

// Dates are 'YYYY-MM-DD' text in the person's own time zone, so they sort and
// compare as text and a purchase never moves to another day.

const pad = n => String(n).padStart(2, '0');

const parts = date => date.split('-').map(Number);

// Whole days since 1970, counted in UTC so clock changes can't add or drop one.
const dayNumber = date => {
  const [y, m, d] = parts(date);
  return Date.UTC(y, m - 1, d) / 86400000;
};

const fromDayNumber = n => new Date(n * 86400000).toISOString().slice(0, 10);

export const today = (now = new Date()) =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

export const isDate = text =>
  typeof text === 'string' && /^\d{4}-\d\d-\d\d$/.test(text)
  && !Number.isNaN(dayNumber(text)) && fromDayNumber(dayNumber(text)) === text;

export const addDays = (date, days) => fromDayNumber(dayNumber(date) + days);

export const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);

const show = (date, options) => new Date(dayNumber(date) * 86400000)
  .toLocaleDateString(locale, { month: 'short', day: 'numeric', timeZone: 'UTC', ...options });

// 'Friday, Jan 8'
export const longDate = date => show(date, { weekday: 'long' });

// 'Jan 8', with the year when it's far enough away to be unclear.
export const shortDate = (date, from) =>
  show(date, Math.abs(daysBetween(from, date)) > 300 ? { year: 'numeric' } : {});

// Months are 'YYYY-MM'.
export const monthOf = date => date.slice(0, 7);

// 'January 2027'
export const monthName = month => show(`${month}-01`, { month: 'long', day: undefined, year: 'numeric' });

export const addMonthsTo = (month, months) => monthOf(addMonths(`${month}-01`, months));

// `day` is the day of the month to aim for. A bill due on the 31st falls on the
// last day of shorter months and returns to the 31st afterwards.
export function addMonths(date, months, day = parts(date)[2]) {
  const [y, m] = parts(date);
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = index % 12 + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad(month)}-${pad(Math.min(day, last))}`;
}
