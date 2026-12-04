import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/store.js';

let n = 0;
const add = (state, name) => S.addItem(state, name, { id: `id${++n}`, now: 1000 });
const names = (items) => items.map((i) => i.name);

function setup(...list) {
  let state = S.emptyState();
  for (const name of list) state = add(state, name).state;
  return state;
}
const idOf = (state, name) => state.items.find((i) => i.name === name).id;

test('new items join the back of the queue', () => {
  const s = setup('Chest', 'Back', 'Legs');
  assert.deepEqual(names(S.queueOf(s)), ['Chest', 'Back', 'Legs']);
});

test('add rejects empty, too long and duplicate names (any case)', () => {
  const s = setup('Chest');
  assert.equal(add(s, '   ').error, 'Enter a name.');
  assert.match(add(s, 'x'.repeat(41)).error, /40 characters/);
  assert.match(add(s, ' chest ').error, /already in the queue/);
  const vaulted = S.vaultItem(s, idOf(s, 'Chest'));
  assert.match(add(vaulted, 'CHEST').error, /already in the vault/);
});

test('add tidies whitespace', () => {
  const s = setup('  Upper   back ');
  assert.equal(s.items[0].name, 'Upper back');
});

test('working off the front item sends it to the back', () => {
  let s = setup('Chest', 'Back', 'Legs');
  s = S.completeItem(s, idOf(s, 'Chest'), 5000);
  assert.deepEqual(names(S.queueOf(s)), ['Back', 'Legs', 'Chest']);
  const chest = S.getItem(s, idOf(s, 'Chest'));
  assert.equal(chest.lastDone, 5000);
  assert.equal(chest.timesDone, 1);
});

test('any item can be worked off, not just the next one', () => {
  let s = setup('Chest', 'Back', 'Legs', 'Arms');
  s = S.completeItem(s, idOf(s, 'Back'));
  assert.deepEqual(names(S.queueOf(s)), ['Chest', 'Legs', 'Arms', 'Back']);
});

test('vaulting takes an item out of the queue; unvaulting puts it at the back', () => {
  let s = setup('Chest', 'Back', 'Legs');
  s = S.vaultItem(s, idOf(s, 'Chest'));
  assert.deepEqual(names(S.queueOf(s)), ['Back', 'Legs']);
  assert.deepEqual(names(S.vaultOf(s)), ['Chest']);
  s = S.unvaultItem(s, idOf(s, 'Chest'));
  assert.deepEqual(names(S.queueOf(s)), ['Back', 'Legs', 'Chest']);
  assert.deepEqual(S.vaultOf(s), []);
});

test('vaulted items cannot be worked off and are listed alphabetically', () => {
  let s = setup('Legs', 'arms', 'Core');
  for (const name of ['Legs', 'arms', 'Core']) s = S.vaultItem(s, idOf(s, name));
  assert.deepEqual(names(S.vaultOf(s)), ['arms', 'Core', 'Legs']);
  assert.equal(S.completeItem(s, idOf(s, 'Legs')), s);
});

test('vaulting keeps the item done history', () => {
  let s = setup('Chest');
  s = S.completeItem(s, idOf(s, 'Chest'), 7000);
  s = S.unvaultItem(S.vaultItem(s, idOf(s, 'Chest')), idOf(s, 'Chest'));
  assert.equal(S.getItem(s, idOf(s, 'Chest')).lastDone, 7000);
});

test('delete removes an item; unknown ids leave state unchanged', () => {
  let s = setup('Chest', 'Back');
  s = S.deleteItem(s, idOf(s, 'Chest'));
  assert.deepEqual(names(s.items), ['Back']);
  assert.equal(S.deleteItem(s, 'nope'), s);
  assert.equal(S.completeItem(s, 'nope'), s);
  assert.equal(S.vaultItem(s, 'nope'), s);
});

test('rename keeps position and checks duplicates', () => {
  let s = setup('Chest', 'Back', 'Legs');
  s = S.renameItem(s, idOf(s, 'Back'), 'Upper back').state;
  assert.deepEqual(names(S.queueOf(s)), ['Chest', 'Upper back', 'Legs']);
  assert.match(S.renameItem(s, idOf(s, 'Legs'), 'chest').error, /already/);
  // renaming to a different case of its own name is fine
  assert.equal(S.renameItem(s, idOf(s, 'Legs'), 'LEGS').state.items.at(-1).name, 'LEGS');
});

test('an item can be moved to any place in the queue', () => {
  const s = setup('Chest', 'Back', 'Legs', 'Arms');
  assert.deepEqual(names(S.queueOf(S.moveItem(s, idOf(s, 'Legs'), 0))), ['Legs', 'Chest', 'Back', 'Arms']);
  assert.deepEqual(names(S.queueOf(S.moveItem(s, idOf(s, 'Chest'), 2))), ['Back', 'Legs', 'Chest', 'Arms']);
  assert.deepEqual(names(S.queueOf(S.moveItem(s, idOf(s, 'Chest'), 3))), ['Back', 'Legs', 'Arms', 'Chest']);
  assert.deepEqual(names(S.queueOf(S.moveItem(s, idOf(s, 'Arms'), 1))), ['Chest', 'Arms', 'Back', 'Legs']);
});

test('moving clamps to the queue and ignores no-ops and vaulted items', () => {
  const s = setup('Chest', 'Back', 'Legs');
  assert.deepEqual(names(S.queueOf(S.moveItem(s, idOf(s, 'Back'), 99))), ['Chest', 'Legs', 'Back']);
  assert.deepEqual(names(S.queueOf(S.moveItem(s, idOf(s, 'Back'), -1))), ['Back', 'Chest', 'Legs']);
  assert.equal(S.moveItem(s, idOf(s, 'Back'), 1), s);
  assert.equal(S.moveItem(s, idOf(s, 'Legs'), 5), s); // already at the back
  assert.equal(S.moveItem(s, idOf(s, 'Back'), NaN), s);
  assert.equal(S.moveItem(s, 'nope', 0), s);
  const vaulted = S.vaultItem(s, idOf(s, 'Back'));
  assert.equal(S.moveItem(vaulted, idOf(s, 'Back'), 0), vaulted);
});

test('moving counts places in the queue only; vaulted items stay put', () => {
  let s = setup('Chest', 'Back', 'Legs', 'Arms', 'Core');
  s = S.vaultItem(s, idOf(s, 'Back'));
  s = S.vaultItem(s, idOf(s, 'Arms'));
  // queue: Chest, Legs, Core
  const moved = S.moveItem(s, idOf(s, 'Core'), 1);
  assert.deepEqual(names(S.queueOf(moved)), ['Chest', 'Core', 'Legs']);
  assert.deepEqual(names(S.vaultOf(moved)), ['Arms', 'Back']);
  assert.equal(moved.items.length, 5);
  assert.deepEqual(names(S.queueOf(S.unvaultItem(moved, idOf(s, 'Back')))), ['Chest', 'Core', 'Legs', 'Back']);
});

test('operations do not mutate the previous state (needed for undo)', () => {
  const s = setup('Chest', 'Back');
  const snapshot = structuredClone(s);
  S.moveItem(s, idOf(s, 'Back'), 0);
  S.completeItem(s, idOf(s, 'Chest'));
  S.vaultItem(s, idOf(s, 'Back'));
  S.deleteItem(s, idOf(s, 'Back'));
  S.renameItem(s, idOf(s, 'Back'), 'Lats');
  assert.deepEqual(s, snapshot);
});

test('formatAgo uses calendar days', () => {
  const now = new Date(2026, 10, 30, 8, 0).getTime();
  assert.equal(S.formatAgo(null, now), 'Not done yet');
  assert.equal(S.formatAgo(new Date(2026, 10, 30, 0, 5).getTime(), now), 'Today');
  assert.equal(S.formatAgo(new Date(2026, 10, 29, 23, 55).getTime(), now), 'Yesterday');
  assert.equal(S.formatAgo(new Date(2026, 10, 27, 12).getTime(), now), '3 days ago');
  assert.equal(S.formatAgo(new Date(2026, 10, 9).getTime(), now), '21 days ago');
  assert.equal(S.formatAgo(new Date(2026, 8, 30).getTime(), now), '61 days ago');
});

test('isDoneToday is true only on the same calendar day', () => {
  const now = new Date(2026, 10, 30, 8, 0).getTime();
  assert.equal(S.isDoneToday({ lastDone: null }, now), false);
  assert.equal(S.isDoneToday({ lastDone: new Date(2026, 10, 30, 0, 5).getTime() }, now), true);
  assert.equal(S.isDoneToday({ lastDone: new Date(2026, 10, 29, 23, 55).getTime() }, now), false);
  let s = setup('Chest', 'Back');
  s = S.completeItem(s, idOf(s, 'Chest'), now);
  assert.equal(S.isDoneToday(S.getItem(s, idOf(s, 'Chest')), now), true);
  assert.equal(S.isDoneToday(S.getItem(s, idOf(s, 'Back')), now), false);
});

test('backup round-trips through normalizeState', () => {
  let s = setup('Chest', 'Back');
  s = S.completeItem(S.vaultItem(s, idOf(s, 'Back')), idOf(s, 'Chest'), 9000);
  const file = JSON.parse(JSON.stringify(S.toBackup(s, { version: '1.0.0' })));
  assert.equal(file.app, 'gym-rotation');
  assert.deepEqual(S.normalizeState(file), s);
  assert.deepEqual(S.normalizeState(s), s);
});

test('normalizeState rejects junk and repairs broken items', () => {
  assert.throws(() => S.normalizeState(null), /not a Gym Rotation backup/);
  assert.throws(() => S.normalizeState({ hello: 1 }), /not a Gym Rotation backup/);
  const fixed = S.normalizeState({
    items: [
      { id: 'a', name: ' Chest ', timesDone: -3, lastDone: 'x' },
      { id: 'a', name: 'Back', vaulted: 'yes' },
      { name: 'chest' },
      { name: '' },
      null,
    ],
  });
  assert.deepEqual(names(fixed.items), ['Chest', 'Back']);
  assert.equal(fixed.items[0].timesDone, 0);
  assert.equal(fixed.items[0].lastDone, null);
  assert.equal(fixed.items[1].vaulted, false);
  assert.notEqual(fixed.items[1].id, 'a');
});
