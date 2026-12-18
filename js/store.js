// Pure rotation-queue logic: no DOM, no storage, so it can be tested in Node.
//
// State shape:
//   { schema: 1, items: [Item] }
//   Item = { id, name, vaulted, lastDone (ms | null), timesDone, createdAt }
//
// The order of `items` is the queue order. Vaulted items stay in the array but
// are left out of the queue; working an item off or unvaulting it moves it to
// the end of the array, which is the back of the queue.

export const SCHEMA = 1;
export const MAX_NAME = 40;

export const SUGGESTIONS = [
  'Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms',
  'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Core',
];

export function emptyState() {
  return { schema: SCHEMA, items: [] };
}

export function makeId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

export function cleanName(name) {
  return String(name ?? '').replace(/\s+/g, ' ').trim();
}

export function getItem(state, id) {
  return state.items.find((i) => i.id === id);
}

function findByName(state, name, exceptId) {
  const key = name.toLocaleLowerCase();
  return state.items.find((i) => i.id !== exceptId && i.name.toLocaleLowerCase() === key);
}

function checkName(state, rawName, exceptId) {
  const name = cleanName(rawName);
  if (!name) return { error: 'Enter a name.' };
  if (name.length > MAX_NAME) return { error: `Keep it to ${MAX_NAME} characters or fewer.` };
  const dup = findByName(state, name, exceptId);
  if (dup) {
    return { error: dup.vaulted ? `${dup.name} is already in the vault.` : `${dup.name} is already in the queue.` };
  }
  return { name };
}

function update(state, id, patch, { toBack = false } = {}) {
  const idx = state.items.findIndex((i) => i.id === id);
  if (idx === -1) return state;
  const updated = { ...state.items[idx], ...patch(state.items[idx]) };
  const items = toBack
    ? [...state.items.slice(0, idx), ...state.items.slice(idx + 1), updated]
    : state.items.map((i, n) => (n === idx ? updated : i));
  return { ...state, items };
}

/** New items join the back of the queue. Returns { state, item } or { state, error }. */
export function addItem(state, rawName, { now = Date.now(), id = makeId() } = {}) {
  const { name, error } = checkName(state, rawName);
  if (error) return { state, error };
  const item = { id, name, vaulted: false, lastDone: null, timesDone: 0, createdAt: now };
  return { state: { ...state, items: [...state.items, item] }, item };
}

/** Work an item off: it moves to the back of the queue. */
export function completeItem(state, id, now = Date.now()) {
  const item = getItem(state, id);
  if (!item || item.vaulted) return state;
  return update(state, id, (i) => ({ lastDone: now, timesDone: i.timesDone + 1 }), { toBack: true });
}

/**
 * Move the day the item was last done to `daysAgo` days before now (0 = today), for when it
 * was marked done a day late. Keeps the time of day, but never ends up in the future. Queue
 * order and the done count stay as they are.
 */
export function setDoneDay(state, id, daysAgo, now = Date.now()) {
  const item = getItem(state, id);
  if (!item || item.lastDone == null || !Number.isInteger(daysAgo) || daysAgo < 0) return state;
  const day = new Date(now);
  day.setDate(day.getDate() - daysAgo);
  const d = new Date(item.lastDone);
  d.setFullYear(day.getFullYear(), day.getMonth(), day.getDate());
  const lastDone = Math.min(d.getTime(), now);
  if (lastDone === item.lastDone) return state;
  return update(state, id, () => ({ lastDone }));
}

/** Take an item out of the queue without deleting it. */
export function vaultItem(state, id) {
  const item = getItem(state, id);
  if (!item || item.vaulted) return state;
  return update(state, id, () => ({ vaulted: true }));
}

/** Put a vaulted item back into the queue, at the back. */
export function unvaultItem(state, id) {
  const item = getItem(state, id);
  if (!item || !item.vaulted) return state;
  return update(state, id, () => ({ vaulted: false }), { toBack: true });
}

export function deleteItem(state, id) {
  if (!getItem(state, id)) return state;
  return { ...state, items: state.items.filter((i) => i.id !== id) };
}

/** Returns { state } or { state, error }. */
export function renameItem(state, id, rawName) {
  if (!getItem(state, id)) return { state };
  const { name, error } = checkName(state, rawName, id);
  if (error) return { state, error };
  return { state: update(state, id, () => ({ name })) };
}

/** Items in the queue, front first. */
export function queueOf(state) {
  return state.items.filter((i) => !i.vaulted);
}

/** Vaulted items, alphabetical. */
export function vaultOf(state) {
  return state.items
    .filter((i) => i.vaulted)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/** Calendar days between two timestamps, in local time. */
export function daysBetween(from, to) {
  const a = new Date(from);
  a.setHours(0, 0, 0, 0);
  const b = new Date(to);
  b.setHours(0, 0, 0, 0);
  return Math.round((b - a) / 86_400_000); // round absorbs DST shifts
}

/** Whether the item was worked off on the same calendar day as now. */
export function isDoneToday(item, now = Date.now()) {
  return item?.lastDone != null && daysBetween(item.lastDone, now) <= 0;
}

/**
 * Muscles picked for today, a visual note only. Stored as { at, ids }: the picks lapse when the
 * day changes, and ids of muscles that are gone or vaulted are dropped. Returns a Set of ids.
 */
export function todaysPicks(picks, state, now = Date.now()) {
  if (!picks || !Number.isFinite(picks.at) || !Array.isArray(picks.ids)) return new Set();
  if (daysBetween(picks.at, now) !== 0) return new Set();
  const inQueue = new Set(queueOf(state).map((i) => i.id));
  return new Set(picks.ids.filter((id) => inQueue.has(id)));
}

export function formatAgo(ts, now = Date.now()) {
  if (ts == null) return 'Not done yet';
  const d = daysBetween(ts, now);
  if (d <= 0) return 'Today';
  if (d === 1) return 'Yesterday';
  return `${d} days ago`;
}

/** Backup file contents. */
export function toBackup(state, { version, now = Date.now() } = {}) {
  return { app: 'gym-rotation', version, exportedAt: new Date(now).toISOString(), state };
}

/**
 * Validate and repair stored or imported data. Accepts a bare state or a
 * backup file. Throws if it is not recognisable; drops broken items.
 */
export function normalizeState(raw) {
  const src = raw && raw.app === 'gym-rotation' && raw.state ? raw.state : raw;
  if (!src || typeof src !== 'object' || !Array.isArray(src.items)) {
    throw new Error('This is not a Gym Rotation backup.');
  }
  const seenIds = new Set();
  const seenNames = new Set();
  const items = [];
  for (const it of src.items) {
    if (!it || typeof it !== 'object') continue;
    const name = cleanName(it.name).slice(0, MAX_NAME);
    if (!name || seenNames.has(name.toLocaleLowerCase())) continue;
    let id = typeof it.id === 'string' && it.id ? it.id : makeId();
    if (seenIds.has(id)) id = makeId();
    seenIds.add(id);
    seenNames.add(name.toLocaleLowerCase());
    items.push({
      id,
      name,
      vaulted: it.vaulted === true,
      lastDone: Number.isFinite(it.lastDone) ? it.lastDone : null,
      timesDone: Number.isInteger(it.timesDone) && it.timesDone >= 0 ? it.timesDone : 0,
      createdAt: Number.isFinite(it.createdAt) ? it.createdAt : Date.now(),
    });
  }
  return { schema: SCHEMA, items };
}
