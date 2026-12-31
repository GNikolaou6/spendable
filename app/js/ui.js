// Small pieces shared by the screens. Text is always added as text, never as HTML.

import { t } from './language.js';
import { CURRENCIES, currencyNow, dotted, parseMoney, plainMoney } from './money.js';
import { isDate } from './dates.js';

export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== 'list') node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat().filter(child => child != null && child !== false));
  return node;
}

let fieldCount = 0;

// A labeled input with room for a hint and an error. `read` returns the value, or
// undefined after showing what is wrong.
function field({ label, hint, input, read }) {
  const id = `field-${++fieldCount}`;
  const error = h('p', { className: 'error', id: `${id}-error`, 'aria-live': 'polite' });
  input.id = id;
  input.setAttribute('aria-describedby', hint ? `${id}-hint ${id}-error` : `${id}-error`);
  input.addEventListener('input', () => {
    error.textContent = '';
    input.removeAttribute('aria-invalid');
  });
  return {
    input,
    node: h('div', { className: 'field' },
      h('label', { htmlFor: id }, label), input,
      hint && h('p', { className: 'hint', id: `${id}-hint` }, hint), error),
    read() {
      const { value, problem } = read(input.value);
      if (!problem) return value;
      error.textContent = problem;
      input.setAttribute('aria-invalid', 'true');
      return undefined;
    },
  };
}

const pesoKeys = {
  oninput({ target, isComposing, inputType }) {
    if (isComposing || inputType === 'insertFromPaste') return;
    const now = dotted(target.value, target.selectionStart);
    if (!now || now.text === target.value) return;
    target.value = now.text;
    target.setSelectionRange(now.caret, now.caret);
  },
  onchange({ target }) {
    const amount = parseMoney(target.value, { times: Infinity, id: 'COP' });
    if (amount !== null) target.value = plainMoney(amount, 'COP');
  },
};

// An `optional` amount left empty reads as null. `check` returns what's wrong with an amount.
// `times` allows larger ones.
export const moneyField = ({
  label, hint, value = '', placeholder = '$0', positive = false, big = false, optional = false,
  check = null, times, currency = currencyNow(),
}) => field({
  label, hint,
  input: h('input', {
    type: 'text', inputMode: 'decimal', autocomplete: 'off', placeholder, value,
    className: big ? 'big' : '', ...(currency === 'COP' && pesoKeys),
  }),
  read(text) {
    if (optional && !text.trim()) return { value: null };
    const amount = parseMoney(text, { times, id: currency });
    const [large, small] = CURRENCIES[currency].typed;
    if (amount === null) return { problem: t`Enter an amount, such as ${large} or ${small}` };
    if (positive && !amount) return { problem: t`Enter an amount above zero` };
    return { value: amount, problem: check?.(amount) };
  },
});

export const dateField = ({ label, hint, value = '', min, max, outside }) => field({
  label, hint,
  input: h('input', { type: 'date', value, min, max }),
  read(text) {
    if (!isDate(text)) return { problem: t`Pick a date` };
    if (text < min || text > max) return { problem: outside };
    return { value: text };
  },
});

export const textField = ({
  label, hint, value = '', placeholder = '', missing, check = null,
}) => field({
  label, hint,
  input: h('input', { type: 'text', autocomplete: 'off', maxLength: 40, placeholder, value }),
  read(text) {
    const name = text.trim();
    return name ? { value: name, problem: check?.(name) } : { problem: missing };
  },
});

// `options` is a list of [value, name].
export const choiceField = ({ label, hint, value, options }) => field({
  label, hint,
  input: h('select', {}, options.map(([id, name]) =>
    h('option', { value: id, selected: id === value }, name))),
  read: chosen => ({ value: chosen }),
});

export function checkBox({ label, checked = false }) {
  const id = `field-${++fieldCount}`;
  const input = h('input', { type: 'checkbox', id, checked });
  return { input, node: h('div', { className: 'check' }, input, h('label', { htmlFor: id }, label)) };
}

// The top of a screen that opens over another one.
export const titleBar = (title, cancel) => h('header', {},
  h('h1', {}, title),
  h('button', { type: 'button', className: 'plain', onclick: cancel }, t`Cancel`));

// A form that checks every field, moves to the first problem, and runs once.
export function form({ fields, extra = [], button, submit }) {
  let busy = false;
  return h('form', {
    noValidate: true,
    async onsubmit(event) {
      event.preventDefault();
      if (busy) return;
      const values = fields.map(f => f.read());
      const wrong = values.indexOf(undefined);
      if (wrong >= 0) {
        fields[wrong].input.focus();
        return;
      }
      busy = true;
      try {
        await submit(values);
      } finally {
        busy = false;
      }
    },
  }, fields.map(f => f.node), extra, h('button', { type: 'submit', className: 'main' }, button));
}

// Asks before something that can't be undone.
export function ask({ title, text, yes, no = t`Cancel` }) {
  return new Promise(resolve => {
    const dialog = h('dialog', { 'aria-labelledby': 'ask-title' },
      h('h2', { id: 'ask-title' }, title), h('p', {}, text),
      h('div', { className: 'buttons' },
        h('button', { type: 'button', onclick: () => dialog.close() }, no),
        h('button', { type: 'button', className: 'danger', onclick: () => dialog.close('yes') }, yes)));
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(dialog.returnValue === 'yes');
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

let toastTimer;

// A short message, with an optional button such as Undo.
export function toast(text, action = null) {
  const box = document.querySelector('#toast');
  const clear = () => box.replaceChildren();
  box.replaceChildren(h('span', {}, text), ...(action ? [h('button', {
    type: 'button', className: 'plain',
    onclick() {
      clear();
      action.run();
    },
  }, action.label)] : []));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(clear, action ? 8000 : 5000);
}
