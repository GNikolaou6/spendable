// Keeps the budget in memory for the screens and in IndexedDB on this device.
//
// A change is a function that takes a budget and returns the next one. The screen
// updates at once. Saving then applies the same function to the stored copy, so two
// open windows can't overwrite each other's changes.

import { upgrade } from './engine.js';

const DATABASE = 'spendable';
const TABLE = 'app';
const KEY = 'budget';

let budget = null;
let opened = null;
let queue = Promise.resolve();
let onChange = () => {};
let onFailure = () => {};

const others = 'BroadcastChannel' in self ? new BroadcastChannel(DATABASE) : null;

function open() {
  opened ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(TABLE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => {
    opened = null;
    throw error;
  });
  return opened;
}

// Reads the stored budget and, when `change` is given, saves the result. Both happen
// in one transaction. Resolves only once the device confirms the save.
async function stored(change = null) {
  const database = await open();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(TABLE, change ? 'readwrite' : 'readonly');
    const table = transaction.objectStore(TABLE);
    let result = null;
    const request = table.get(KEY);
    request.onsuccess = () => {
      result = upgrade(request.result ?? null);
      if (!change) return;
      try {
        result = change(result);
        if (result) table.put(result, KEY);
        else table.delete(KEY);
      } catch (error) {
        transaction.abort();
        reject(error);
      }
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}

export const current = () => budget;

export async function load({ changed, failed }) {
  onChange = changed;
  onFailure = failed;
  budget = await stored();
  if (others) {
    others.onmessage = async () => {
      await queue;
      budget = await stored();
      onChange();
    };
  }
}

// Returns a promise for whether the change was saved.
export function commit(change) {
  budget = change(budget);
  onChange();
  const saved = queue.then(async () => {
    try {
      await stored(change);
      others?.postMessage('changed');
      return true;
    } catch (error) {
      console.error(error);
      // Go back to what is really stored, so the screen never shows an unsaved change.
      budget = await stored().catch(() => budget);
      onChange();
      onFailure();
      return false;
    }
  });
  queue = saved;
  return saved;
}
