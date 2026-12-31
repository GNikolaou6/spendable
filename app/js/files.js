// Saving a backup file to the device and picking one to restore.

import { makeBackup, readBackup } from './backup.js';
import { shortDate, today } from './dates.js';
import { backupDue, catchUp } from './engine.js';
import { commit, current } from './store.js';
import { ask, h, toast } from './ui.js';

const LARGEST = 20_000_000;

export function saveBackup() {
  const day = today();
  const budget = { ...current(), backedUp: day };
  const url = URL.createObjectURL(new Blob([makeBackup(budget, day)], { type: 'application/json' }));
  h('a', { href: url, download: `spendable-backup-${day}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  commit(b => b && { ...b, backedUp: day });
  toast('Backup made. It’s in your downloads. Keep a copy off this device too');
}

// A reminder on Home. One tap saves the file.
export const backupCard = budget => backupDue(budget, today()) && h('button', {
  type: 'button', className: 'card', onclick: saveBackup,
}, h('span', { className: 'row' },
  h('span', {}, 'Save a backup'),
  h('small', {}, budget.backedUp
    ? `Last saved ${shortDate(budget.backedUp, today())}` : 'Your budget is only on this device')));

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

async function restore(file) {
  const text = file.size > LARGEST ? '' : await file.text().catch(() => '');
  const { problem, budget, saved } = readBackup(text);
  if (problem) {
    toast(problem);
    return;
  }
  const before = current();
  const when = shortDate(saved, today());
  if (before) {
    const sure = await ask({
      title: 'Replace your budget?', yes: 'Replace it', no: 'Keep mine',
      text: `This backup is from ${when}, with ${count(budget.purchases.length, 'expense')} and ${
        count(budget.bills.length, 'bill')}. It replaces everything in the app now.`,
    });
    if (!sure) return;
  }
  // Paychecks that arrived since the backup are added.
  location.hash = '#home';
  if (await commit(() => catchUp(budget, today()))) {
    toast(`Backup from ${when} restored`, before && { label: 'Undo', run: () => commit(() => before) });
  }
}

export function restoreButton(className = '') {
  const input = h('input', {
    type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'Backup file',
    onchange() {
      const [file] = input.files;
      if (file) restore(file);
      // Lets the same file be picked again.
      input.value = '';
    },
  });
  return [input, h('button', { type: 'button', className, onclick: () => input.click() }, 'Restore a backup')];
}
