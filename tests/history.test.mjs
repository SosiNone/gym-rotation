import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/store.js';
import * as H from '../js/history.js';

let n = 0;
const add = (state, name) => S.addItem(state, name, { id: `h${++n}`, now: 1000 }).state;

/** Apply changes one after another, recording each; returns { state, history, states }. */
function run(start, ...changes) {
  let state = start;
  let history = [];
  const states = [start];
  for (const [label, fn] of changes) {
    history = H.record(history, { label, prev: state, at: states.length });
    state = fn(state);
    states.push(state);
  }
  return { state, history, states };
}

test('record keeps the newest entries up to the limit', () => {
  let h = [];
  for (let i = 0; i < 5; i++) h = H.record(h, { label: `c${i}`, prev: S.emptyState(), at: i }, 3);
  assert.deepEqual(h.map((e) => e.label), ['c2', 'c3', 'c4']);
});

test('going back restores the state from just before that change and undoes later ones', () => {
  const { state, history, states } = run(
    S.emptyState(),
    ['Added Chest', (s) => add(s, 'Chest')],
    ['Added Back', (s) => add(s, 'Back')],
    ['Added Legs', (s) => add(s, 'Legs')],
  );
  const res = H.goBack(history, 1, state, 99);
  assert.equal(res.state, states[1]);
  assert.deepEqual(res.state.items.map((i) => i.name), ['Chest']);
  assert.equal(res.history.length, 4);
  assert.deepEqual(res.history.at(-1), { label: 'Undid 2 changes', at: 99, prev: state });
});

test('going back can itself be undone', () => {
  const { state, history } = run(S.emptyState(), ['Added Chest', (s) => add(s, 'Chest')]);
  const back = H.goBack(history, 0, state);
  assert.equal(back.history.at(-1).label, 'Undid 1 change');
  const again = H.goBack(back.history, back.history.length - 1, back.state);
  assert.equal(again.state, state);
});

test('going back to a missing entry does nothing', () => {
  assert.equal(H.goBack([], 0, S.emptyState()), null);
});

test('normalizeHistory survives a round trip and drops junk', () => {
  const { history } = run(S.emptyState(), ['Added Chest', (s) => add(s, 'Chest')], ['Added Back', (s) => add(s, 'Back')]);
  assert.deepEqual(H.normalizeHistory(JSON.parse(JSON.stringify(history))), history);
  assert.deepEqual(H.normalizeHistory(null), []);
  assert.deepEqual(H.normalizeHistory([null, { label: 'x', at: 1, prev: 'nope' }, { label: 2, at: 1, prev: S.emptyState() }]), []);
});

test('formatWhen', () => {
  const now = 10 * 86400000;
  assert.equal(H.formatWhen(now - 20000, now), 'Just now');
  assert.equal(H.formatWhen(now - 5 * 60000, now), '5 min ago');
  assert.equal(H.formatWhen(now - 3 * 3600000, now), '3 h ago');
  assert.equal(H.formatWhen(now - 30 * 3600000, now), 'Yesterday');
  assert.equal(H.formatWhen(now - 3 * 86400000, now), '3 days ago');
});
