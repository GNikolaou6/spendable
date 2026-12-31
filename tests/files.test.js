// Runs only in Node, because a browser can't list a folder.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { SPANISH } from '../app/js/es.js';
import { same, test } from './check.js';
import { textsIn } from './texts.js';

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

test('Publishing can still find what it fills in', () => {
  const worker = readFileSync(new URL('sw.js', app), 'utf8');
  for (const line of ["const VERSION = 'dev';", 'const FINGERPRINTS = {};']) {
    same(worker.split(line).length, 2);
  }
});

test('Every text has its Spanish, with the same values in it, and nothing is left over', () => {
  const used = readdirSync(new URL('js/', app))
    .flatMap(file => textsIn(readFileSync(new URL(`js/${file}`, app), 'utf8')));
  same(used.length > 300, true);
  same([...new Set(used)].sort(), Object.keys(SPANISH).sort());
  const values = text => [...new Set(text.match(/\{\d\}/g))].sort();
  for (const [english, spanish] of Object.entries(SPANISH)) same([english, values(spanish)], [english, values(english)]);
});

test('The way out of a stuck screen depends on no other file', () => {
  same(/\bimport\b/.test(readFileSync(new URL('js/start.js', app), 'utf8')), false);
  same(readFileSync(new URL('index.html', app), 'utf8').includes('id="loading"'), true);
});
