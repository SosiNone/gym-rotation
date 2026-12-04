// History of changes, so any recent one can be undone. Pure functions, no DOM.
//
// Each entry is { label, at, prev }: what changed, when, and the whole state from just
// before it. Going back restores a snapshot, so it also undoes everything after it, and is
// itself recorded, which means going back can be undone too. Oldest first.

import { normalizeState } from './store.js';

export const HISTORY_LIMIT = 30;

/** Add a change, dropping the oldest ones past the limit. */
export function record(history, { label, prev, at = Date.now() }, limit = HISTORY_LIMIT) {
  return [...history, { label, at, prev }].slice(-limit);
}

/**
 * Go back to just before history[index]: that change and every later one are undone.
 * Returns the state to use and the history with the step back recorded, or null for a bad index.
 */
export function goBack(history, index, current, now = Date.now()) {
  const entry = history[index];
  if (!entry) return null;
  const n = history.length - index;
  return {
    state: entry.prev,
    history: record(history, { label: `Undid ${n} change${n === 1 ? '' : 's'}`, prev: current, at: now }),
  };
}

/** History read back from storage; entries that don't make sense are dropped. */
export function normalizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const e of raw) {
    if (!e || typeof e.label !== 'string' || !Number.isFinite(e.at)) continue;
    try {
      out.push({ label: e.label, at: e.at, prev: normalizeState(e.prev) });
    } catch { /* skip */ }
  }
  return out.slice(-HISTORY_LIMIT);
}

export function formatWhen(at, now = Date.now()) {
  const min = Math.floor((now - at) / 60000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'Yesterday' : `${d} days ago`;
}
