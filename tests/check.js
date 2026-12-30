// A very small test runner that works the same in a browser and in Node.

const tests = [];

export const test = (name, run) => tests.push({ name, run });

// The order of an object's keys doesn't matter.
const sorted = (key, value) => (value && typeof value === 'object' && !Array.isArray(value)
  ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value);

export function same(actual, expected) {
  const [a, b] = [actual, expected].map(value => JSON.stringify(value, sorted));
  if (a !== b) throw new Error(`Expected ${b} but got ${a}`);
}

export const runAll = () => tests.map(({ name, run }) => {
  try {
    run();
    return { name, error: null };
  } catch (error) {
    return { name, error: error.message };
  }
});
