// Release a new version: `npm run bump` (patch), `npm run bump minor`, `npm run bump 2.0.0`.
// Updates js/version.js and sw.js together; the changed sw.js is what makes
// installed phones notice the update.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const files = ['js/version.js', 'sw.js'].map((f) => resolve(root, f));
const pattern = /(VERSION = ')(\d+)\.(\d+)\.(\d+)(')/;

const src = await readFile(files[0], 'utf8');
const m = src.match(pattern);
if (!m) throw new Error('No VERSION found in js/version.js');
let [major, minor, patch] = m.slice(2, 5).map(Number);

const arg = process.argv[2] ?? 'patch';
let next;
if (/^\d+\.\d+\.\d+$/.test(arg)) next = arg;
else if (arg === 'major') next = `${major + 1}.0.0`;
else if (arg === 'minor') next = `${major}.${minor + 1}.0`;
else if (arg === 'patch') next = `${major}.${minor}.${patch + 1}`;
else throw new Error(`Unknown bump "${arg}". Use patch, minor, major or x.y.z.`);

for (const file of files) {
  const text = await readFile(file, 'utf8');
  if (!pattern.test(text)) throw new Error(`No VERSION found in ${file}`);
  await writeFile(file, text.replace(pattern, `$1${next}$5`));
}
console.log(`${major}.${minor}.${patch} → ${next}`);
