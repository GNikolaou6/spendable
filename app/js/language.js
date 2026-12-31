// The language of everything on screen. English text is written where it's used, as
// t`Add expense` or t`${amount} left`. es.js has the Spanish for each one.
//
// The choice is kept apart from the budget, because it's made before there is one. It's
// read once, so changing it loads the page again.

import { SPANISH } from './es.js';

const KEY = 'spendable-language';

export const LANGUAGES = [['en', 'English'], ['es', 'Español']];

function saved() {
  try {
    const id = localStorage.getItem(KEY);
    return LANGUAGES.some(([known]) => known === id) ? id : null;
  } catch {
    return null;
  }
}

const choice = saved();

export const hasLanguage = choice !== null;
export const language = choice ?? 'en';
// For dates. Amounts look the same in both, because they're US dollars.
export const locale = language === 'es' ? 'es-US' : 'en-US';

// Returns false when the browser doesn't keep the choice.
export function setLanguage(id) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    return false;
  }
  if (id !== language) location.reload();
  return true;
}

// In es.js, {0} stands for the first value in the text, {1} for the second, and so on.
export function translate(texts, parts, values) {
  const key = parts.map((part, i) => (i ? `{${i - 1}}${part}` : part)).join('');
  return (texts[key] ?? key).replace(/\{(\d)\}/g, (_, i) => values[i]);
}

export const t = (parts, ...values) => translate(language === 'es' ? SPANISH : {}, parts, values);

// For Spanish dates, which start with a small letter.
export const capital = text => text.charAt(0).toUpperCase() + text.slice(1);
