import { runAll } from './check.js';
import './backup.test.js';
import './engine.test.js';
import './files.test.js';
import './language.test.js';
import './money.test.js';

const results = runAll();
const failed = results.filter(r => r.error);
for (const r of results) console.log(r.error ? `FAIL  ${r.name}\n      ${r.error}` : `ok    ${r.name}`);
console.log(`\n${results.length - failed.length} of ${results.length} passed`);
if (failed.length || !results.length) process.exit(1);
