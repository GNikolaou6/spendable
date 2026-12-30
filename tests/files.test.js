// Runs only in Node, because a browser can't list a folder.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { same, test } from './check.js';

const app = new URL('../app/', import.meta.url);

test('The offline copy lists every file in the app', () => {
  const [, list] = readFileSync(new URL('sw.js', app), 'utf8').match(/const FILES = \[([^\]]*)\]/);
  const listed = [...list.matchAll(/'([^']+)'/g)].map(m => m[1]).sort();
  const real = readdirSync(app, { recursive: true })
    .map(file => file.replaceAll('\\', '/'))
    .filter(file => file !== 'sw.js' && statSync(new URL(file, app)).isFile())
    .map(file => (file === 'index.html' ? './' : file)).sort();
  same(listed, real);
});

test('Publishing can still find the version to replace', () => {
  same(readFileSync(new URL('sw.js', app), 'utf8').split("const VERSION = 'dev';").length, 2);
});
