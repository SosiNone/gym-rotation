// Guards for the update mechanism: a release must change sw.js, and every
// app file must be in its offline cache list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { VERSION } from '../js/version.js';

const root = resolve(import.meta.dirname, '..');
const sw = await readFile(resolve(root, 'sw.js'), 'utf8');
const assets = JSON.parse(
  sw.match(/const ASSETS = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"').replace(/,\s*\]/, ']'),
);

test('sw.js and js/version.js carry the same version', () => {
  assert.equal(sw.match(/const VERSION = '([^']+)'/)[1], VERSION);
});

test('every cached asset exists', async () => {
  for (const url of assets) {
    if (url === './') continue;
    await access(resolve(root, url));
  }
});

test('every app file is in the offline cache list', async () => {
  for (const dir of ['css', 'js', 'icons']) {
    for (const f of await readdir(resolve(root, dir))) {
      assert.ok(assets.includes(`./${dir}/${f}`), `${dir}/${f} is missing from ASSETS in sw.js`);
    }
  }
});
