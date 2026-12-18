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

test('operations do not mutate the previous state (needed for undo)', () => {
  const s = setup('Chest', 'Back');
  const snapshot = structuredClone(s);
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

test('setDoneDay moves the last-done day back, keeping the time of day', () => {
  const now = new Date(2026, 11, 18, 9, 0).getTime();
  let s = setup('Chest', 'Back');
  s = S.completeItem(s, idOf(s, 'Chest'), new Date(2026, 11, 18, 8, 30).getTime());
  const before = S.getItem(s, idOf(s, 'Chest'));
  const moved = S.setDoneDay(s, idOf(s, 'Chest'), 1, now);
  const chest = S.getItem(moved, idOf(s, 'Chest'));
  assert.equal(chest.lastDone, new Date(2026, 11, 17, 8, 30).getTime());
  assert.equal(chest.timesDone, before.timesDone);
  assert.deepEqual(names(S.queueOf(moved)), names(S.queueOf(s)));
  assert.equal(S.formatAgo(chest.lastDone, now), 'Yesterday');
});

test('setDoneDay never lands in the future and ignores items never done', () => {
  const now = new Date(2026, 11, 18, 9, 0).getTime();
  let s = setup('Chest', 'Back');
  s = S.completeItem(s, idOf(s, 'Chest'), new Date(2026, 11, 16, 20, 0).getTime());
  const today = S.setDoneDay(s, idOf(s, 'Chest'), 0, now);
  assert.equal(S.getItem(today, idOf(s, 'Chest')).lastDone, now);
  assert.equal(S.setDoneDay(s, idOf(s, 'Back'), 1, now), s);
  assert.equal(S.setDoneDay(s, idOf(s, 'Chest'), 2, now), s); // already that day
  assert.equal(S.setDoneDay(s, idOf(s, 'Chest'), -1, now), s);
});

test('picks for today lapse on a new day and skip gone or vaulted muscles', () => {
  const s = setup('Chest', 'Back', 'Legs');
  const [chest, back, legs] = ['Chest', 'Back', 'Legs'].map((name) => idOf(s, name));
  const noon = new Date(2026, 11, 18, 12).getTime();
  const picks = { at: noon, ids: [chest, back, legs, 'gone'] };
  const later = new Date(2026, 11, 18, 23, 59).getTime();
  assert.deepEqual([...S.todaysPicks(picks, s, later)], [chest, back, legs]);
  assert.deepEqual([...S.todaysPicks(picks, S.vaultItem(s, back), later)], [chest, legs]);
  const tomorrow = new Date(2026, 11, 19, 0, 1).getTime();
  assert.equal(S.todaysPicks(picks, s, tomorrow).size, 0);
  assert.equal(S.todaysPicks(null, s, later).size, 0);
  assert.equal(S.todaysPicks({ at: 'x', ids: [chest] }, s, later).size, 0);
});
