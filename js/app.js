import { VERSION } from './version.js';
import * as S from './store.js';
import * as H from './history.js';

const STATE_KEY = 'gym-rotation/state';
const UI_KEY = 'gym-rotation/ui';
const HISTORY_KEY = 'gym-rotation/history';

const $ = (id) => document.getElementById(id);
const els = Object.fromEntries(
  [
    'queueList', 'queueCount', 'emptyQueue', 'floor', 'vaultSection', 'vaultList', 'vaultCount',
    'addBtn', 'menuBtn', 'historyBtn', 'toast', 'toastText', 'fx',
    'historySheet', 'historyList', 'historyEmpty', 'historyHint', 'historyGo',
    'nameDialog', 'nameForm', 'nameTitle', 'nameInput', 'nameSubmit', 'nameError', 'suggestBox', 'suggestions',
    'itemSheet', 'itemTitle', 'itemMeta',
    'menuSheet', 'exportBtn', 'importBtn', 'importInput', 'checkUpdateBtn', 'menuStatus', 'versionText',
    'updateBanner', 'updateBtn', 'installBanner', 'installText', 'installBtn', 'installDismiss',
  ].map((id) => [id, $(id)]),
);

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

// ---------------------------------------------------------------- storage

function loadState() {
  let raw = null;
  try {
    raw = localStorage.getItem(STATE_KEY);
    return raw ? S.normalizeState(JSON.parse(raw)) : S.emptyState();
  } catch {
    // Keep unreadable data aside rather than overwrite it.
    try { if (raw) localStorage.setItem(`${STATE_KEY}.unreadable-${Date.now()}`, raw); } catch { /* ignore */ }
    return S.emptyState();
  }
}

function saveState() {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    showToast('Could not save: storage is full or blocked.');
  }
}

function loadHistory() {
  try { return H.normalizeHistory(JSON.parse(localStorage.getItem(HISTORY_KEY))); } catch { return []; }
}

/** Keep as much history as fits; it is a nicety, so running out of room only shortens it. */
function saveHistory() {
  while (true) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(changes));
      return;
    } catch {
      if (!changes.length) return;
      changes = changes.slice(Math.ceil(changes.length / 2));
    }
  }
}

function loadUi() {
  try { return JSON.parse(localStorage.getItem(UI_KEY)) || {}; } catch { return {}; }
}

function saveUi() {
  try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch { /* not important */ }
}

let persistAsked = false;
function askPersistentStorage() {
  if (persistAsked || !state.items.length) return;
  persistAsked = true;
  navigator.storage?.persist?.().catch(() => {});
}

let state = loadState();
let changes = loadHistory();
const ui = loadUi();

/**
 * Replace the state, save it and redraw. The change goes into the history under its label,
 * so it can be undone from there; toast: also say it in a short message.
 */
function commit(next, { label, toast = false, flashId, enterId } = {}) {
  if (next === state) return;
  const prev = state;
  state = next;
  saveState();
  if (label) {
    changes = H.record(changes, { label, prev });
    saveHistory();
  }
  render({ flashId, enterId });
  askPersistentStorage();
  if (label && toast) showToast(label);
}

// ---------------------------------------------------------------- rendering

const ICON_MORE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
const ICON_CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_GRIP = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.7"/><circle cx="15" cy="6" r="1.7"/><circle cx="9" cy="12" r="1.7"/><circle cx="15" cy="12" r="1.7"/><circle cx="9" cy="18" r="1.7"/><circle cx="15" cy="18" r="1.7"/></svg>';

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

function icon(markup) {
  const t = document.createElement('template');
  t.innerHTML = markup;
  return t.content.firstElementChild;
}

/** The ⋯ button: opens the same sheet as tapping the row, but can be seen. */
function moreButton(item) {
  return h(
    'button',
    { class: 'icon-btn more-btn', type: 'button', 'data-action': 'open', 'aria-label': `Edit or delete ${item.name}` },
    icon(ICON_MORE),
  );
}

/** The grip: drag it to move the block, or use the arrow keys on it. */
function gripButton(item, index, count) {
  return h(
    'button',
    {
      class: 'icon-btn grip',
      type: 'button',
      'data-action': 'move',
      'aria-label': `Move ${item.name} (${index + 1} of ${count})`,
      'aria-keyshortcuts': 'ArrowUp ArrowDown',
    },
    icon(ICON_GRIP),
  );
}

function doneText(item, now) {
  return item.lastDone == null ? 'Not done yet' : `Done ${S.formatAgo(item.lastDone, now).toLowerCase()}`;
}

/** "Done today" gets a check in front of it, to go with the highlighted block. */
function doneMeta(item, now) {
  const text = doneText(item, now);
  return S.isDoneToday(item, now) ? h('span', { class: 'done-mark' }, icon(ICON_CHECK), text) : text;
}

/** A muscle worked off today gets the done-today class, which highlights its block. */
function rowClass(base, item, now) {
  return S.isDoneToday(item, now) ? `${base} done-today` : base;
}

function queueRow(item, index, count, now) {
  const isNext = index === 0;
  const meta = isNext
    ? h('span', { class: 'meta' }, h('b', {}, 'Up next'), ' · ', doneMeta(item, now))
    : h('span', { class: 'meta' }, doneMeta(item, now));
  const li = h(
    'li',
    { class: rowClass(isNext ? 'row is-next' : 'row', item, now), 'data-id': item.id },
    h(
      'button',
      { class: 'row-main', type: 'button', 'data-action': 'open' },
      h('span', { class: 'pos' }, String(index + 1)),
      h('span', { class: 'row-text' }, h('span', { class: 'name' }, item.name), meta),
    ),
    moreButton(item),
  );
  if (count > 1) li.append(gripButton(item, index, count)); // nothing to rearrange with one block
  return li;
}

function vaultRow(item, now) {
  return h(
    'li',
    { class: rowClass('row', item, now), 'data-id': item.id },
    h(
      'button',
      { class: 'row-main', type: 'button', 'data-action': 'open' },
      h('span', { class: 'row-text' }, h('span', { class: 'name' }, item.name), h('span', { class: 'meta' }, doneMeta(item, now))),
    ),
    moreButton(item),
    h('button', { class: 'pill-btn', type: 'button', 'data-action': 'unvault' }, 'Unvault'),
  );
}

let firstRender = true;

/**
 * Redraw everything. flashId: highlight that queue block. enterId: that block
 * just popped, so it drops onto the top of the tower instead of sliding there.
 */
function render({ flashId, enterId } = {}) {
  clearHold(); // its block is about to be replaced
  stopDrag(); // same, but its blocks stay where they are so they can be animated from there

  // Remember where rows and the floor were, so moves can be animated (FLIP).
  const before = new Map();
  for (const li of els.queueList.children) before.set(li.dataset.id, li.getBoundingClientRect().top);
  const floorTop = els.floor.getBoundingClientRect().top;

  const now = Date.now();
  const queue = S.queueOf(state);
  const vault = S.vaultOf(state);

  els.queueList.replaceChildren(...queue.map((item, i) => queueRow(item, i, queue.length, now)));
  els.queueCount.textContent = queue.length ? String(queue.length) : '';

  els.emptyQueue.hidden = queue.length > 0;
  els.emptyQueue.textContent = state.items.length
    ? 'Everything is in the vault. Unvault a muscle to bring it back into the rotation.'
    : 'Nothing in your rotation yet. Tap + to add the muscles you train.';

  els.vaultSection.hidden = vault.length === 0;
  els.vaultSection.open = Boolean(ui.vaultOpen);
  els.vaultList.replaceChildren(...vault.map((item) => vaultRow(item, now)));
  els.vaultCount.textContent = String(vault.length);

  // The tower grows and shrinks upwards: keep the floor where it was on screen.
  const floorShift = els.floor.getBoundingClientRect().top - floorTop;
  if (!firstRender && Math.abs(floorShift) >= 1) window.scrollBy(0, floorShift);

  if (!reduceMotion.matches) animateTower(before, firstRender, enterId);
  firstRender = false;
  if (flashId) {
    els.queueList.querySelector(`[data-id="${CSS.escape(flashId)}"]`)?.classList.add('flash');
  }
}

/**
 * Blocks that lost the block under them fall and land; a block that moved up
 * slides there; a block that just popped (enterId) drops back onto the top.
 */
function animateTower(before, isFirst, enterId) {
  for (const li of els.queueList.children) {
    const top = before.get(li.dataset.id);
    if (li.dataset.id === enterId) {
      // Waits for the burst to clear, then falls onto the tower and settles.
      li.animate(
        [
          { transform: 'translateY(-48px)', opacity: 0, easing: 'cubic-bezier(.55,0,1,.45)' },
          { transform: 'none', opacity: 1, offset: 0.7, easing: 'ease-out' },
          { transform: 'translateY(-3px)', offset: 0.85, easing: 'ease-in' },
          { transform: 'none' },
        ],
        { duration: 420, delay: 160, fill: 'backwards' },
      );
      continue;
    }
    if (top == null) {
      // A new block drops onto the top of the tower (not on the first draw of the app).
      if (!isFirst) {
        li.animate([{ transform: 'translateY(-40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], {
          duration: 300,
          easing: 'cubic-bezier(.55,0,1,.45)',
        });
      }
      continue;
    }
    const dy = top - li.getBoundingClientRect().top;
    if (Math.abs(dy) < 1) continue;
    if (dy < 0) {
      // Falls down, then settles with a small bounce.
      li.animate(
        [
          { transform: `translateY(${dy}px)`, easing: 'cubic-bezier(.5,0,.9,.55)' },
          { transform: 'none', offset: 0.7, easing: 'ease-out' },
          { transform: 'translateY(-3px)', offset: 0.85, easing: 'ease-in' },
          { transform: 'none' },
        ],
        { duration: 440 },
      );
    } else {
      li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], {
        duration: 440,
        easing: 'cubic-bezier(.2,.8,.2,1)',
      });
    }
  }
}

/** Start at the floor, where the muscle up next stands, clear of the + button. */
function scrollToFloor() {
  const clearance = innerHeight - els.addBtn.getBoundingClientRect().top + 12;
  const below = els.floor.getBoundingClientRect().bottom - (innerHeight - clearance);
  if (below > 0) window.scrollBy(0, below);
}

// ---------------------------------------------------------------- actions

function nameOf(id) {
  return S.getItem(state, id)?.name ?? '';
}

/** at: where the pop starts, in viewport pixels (default: the row's centre). */
function doDone(id, at) {
  const name = nameOf(id);
  burst(queueRowEl(id), at);
  commit(S.completeItem(state, id), { toast: true, label: `${name} done`, flashId: id, enterId: id });
  navigator.vibrate?.(30);
}

function doVault(id) {
  const name = nameOf(id);
  commit(S.vaultItem(state, id), { toast: true, label: `${name} vaulted` });
}

function doUnvault(id) {
  const name = nameOf(id);
  commit(S.unvaultItem(state, id), { toast: true, label: `${name} back in the queue`, flashId: id });
}

function doDelete(id) {
  const name = nameOf(id);
  commit(S.deleteItem(state, id), { toast: true, label: `${name} deleted` });
}

// A tap on a block or its ⋯ opens the options. Keyboard and screen-reader users,
// who can't hold, mark a muscle done from there.
els.queueList.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action="open"]');
  if (btn) openItemSheet(btn.closest('[data-id]').dataset.id);
});

els.vaultList.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const id = btn.closest('[data-id]').dataset.id;
  if (btn.dataset.action === 'unvault') doUnvault(id);
  else openItemSheet(id);
});

els.vaultSection.addEventListener('toggle', () => {
  if (els.vaultSection.hidden) return;
  ui.vaultOpen = els.vaultSection.open;
  saveUi();
});

// ---------------------------------------------------------------- hold to complete
//
// Press and hold a queue row to mark it done: the row fills from
// the finger, swells, trembles, then pops. A quick tap still opens the sheet.

const HOLD_MS = 600; // time to fill the row
const ARM = 0.15; // nothing shows for this share of HOLD_MS, so taps and scrolls stay quiet
const TAP_MAX = 0.3; // let go before this and it was a tap; after it, the click is swallowed
const MOVE_SLOP = 10; // px the finger may drift before the hold is dropped
const TICKS = [0.33, 0.66]; // haptic ticks on the way up (Android)

let hold = null;
let swallowClick = false; // the click after a hold must not open the sheet (or hit what slid under the finger)

const easeOut = (x) => 1 - (1 - x) ** 3;

function queueRowEl(id) {
  return els.queueList.querySelector(`[data-id="${CSS.escape(id)}"]`);
}

function startHold(li, e) {
  const r = li.getBoundingClientRect();
  const x = e.clientX - r.left;
  const y = e.clientY - r.top;
  const radius = Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y));
  const fill = h('span', { class: 'hold-fill' });
  Object.assign(fill.style, {
    left: `${x}px`,
    top: `${y}px`,
    width: `${2 * radius}px`,
    height: `${2 * radius}px`,
    transform: 'scale(0)',
  });
  li.prepend(fill);
  hold = {
    li, fill, id: li.dataset.id, pointerId: e.pointerId,
    x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY,
    t: -ARM, dir: 1, tick: 0, last: performance.now(), raf: 0,
  };
  hold.raf = requestAnimationFrame(stepHold);
}

function stepHold(now) {
  const dt = Math.min(now - hold.last, 64);
  hold.last = now;
  hold.t += (hold.dir > 0 ? dt : -3 * dt) / HOLD_MS; // drains three times faster than it fills
  if (hold.t >= 1) return popHold();
  if (hold.dir < 0 && hold.t <= 0) return clearHold();
  paintHold(now);
  hold.raf = requestAnimationFrame(stepHold);
}

function paintHold(now) {
  const { li, fill } = hold;
  const t = Math.max(hold.t, 0);
  li.classList.toggle('holding', hold.t > 0);
  fill.style.transform = `scale(${easeOut(Math.min(t / 0.85, 1)).toFixed(4)})`;
  while (hold.dir > 0 && hold.tick < TICKS.length && t >= TICKS[hold.tick]) {
    hold.tick++;
    navigator.vibrate?.(8);
  }
  if (reduceMotion.matches) return;
  // Press in a little, then swell and tremble harder and harder until it pops.
  const press = 0.015 * Math.min(t * 5, 1);
  const scale = 1 - press + 0.05 * t ** 3;
  const k = Math.max(0, (t - 0.55) / 0.45) ** 2;
  const dx = Math.sin(now * 0.11) * 1.8 * k;
  const rot = Math.sin(now * 0.083) * 0.35 * k;
  li.style.transform = `translateX(${dx.toFixed(2)}px) rotate(${rot.toFixed(3)}deg) scale(${scale.toFixed(4)})`;
}

/** Finger lifted or wandered off: drain the fill. */
function releaseHold() {
  if (!hold || hold.dir < 0) return;
  if (hold.t > TAP_MAX) swallowClick = true;
  hold.dir = -1;
  if (hold.t <= 0) clearHold();
}

function clearHold() {
  if (!hold) return;
  cancelAnimationFrame(hold.raf);
  const { li, fill } = hold;
  hold = null;
  fill.remove();
  li.classList.remove('holding');
  li.style.transform = '';
}

function popHold() {
  const { id, x, y } = hold;
  clearHold();
  swallowClick = true; // the finger is still down
  doDone(id, { x, y });
}

els.queueList.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || e.button !== 0) return;
  const li = e.target.closest('.row');
  // The row itself; not ⋯, which only opens the options.
  if (!li || !e.target.closest('.row-main')) return;
  if (hold) {
    if (hold.li === li && hold.dir < 0) {
      // Pressed again while it drains: carry on from where it is.
      Object.assign(hold, { dir: 1, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY });
      return;
    }
    clearHold();
  }
  startHold(li, e);
});

// Long-press menus (Android) and callouts would fight the hold.
els.queueList.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('pointerdown', () => { swallowClick = false; }, true);

window.addEventListener('pointermove', (e) => {
  if (!hold || hold.dir < 0 || e.pointerId !== hold.pointerId) return;
  hold.x = e.clientX;
  hold.y = e.clientY;
  if (Math.hypot(hold.x - hold.x0, hold.y - hold.y0) > MOVE_SLOP) releaseHold();
});

for (const type of ['pointerup', 'pointercancel']) {
  window.addEventListener(type, (e) => {
    if (hold && e.pointerId === hold.pointerId) releaseHold();
  });
}

window.addEventListener('blur', releaseHold);

window.addEventListener('click', (e) => {
  if (!swallowClick || e.detail === 0) return;
  swallowClick = false;
  e.preventDefault();
  e.stopPropagation();
}, true);

// ---------------------------------------------------------------- drag to rearrange
//
// The grip on a block picks it up: drag it up or down the tower and the blocks
// it passes make room. Near the top or bottom of the screen the page scrolls.
// Arrow keys on the grip move the block one place at a time.

const EDGE = 64; // px from the top or bottom of the screen where a drag scrolls the page
const topbar = document.querySelector('.topbar');

let drag = null;

const centre = (slot) => slot.top + slot.height / 2;

function startDrag(li, grip, e) {
  clearHold();
  const rows = [...els.queueList.children];
  drag = {
    li, rows, id: li.dataset.id, index: rows.indexOf(li), pointerId: e.pointerId,
    // Where each block stands, in page coordinates, so the page can scroll under the drag.
    slots: rows.map((r) => {
      const b = r.getBoundingClientRect();
      return { top: b.top + scrollY, height: b.height };
    }),
    gap: parseFloat(getComputedStyle(els.queueList).rowGap) || 0,
    y0: e.clientY + scrollY, y: e.clientY, raf: 0,
  };
  drag.target = drag.index;
  try { grip.setPointerCapture(e.pointerId); } catch { /* fine without */ }
  li.classList.add('dragging');
  for (const row of rows) if (row !== li) row.style.transition = 'transform 0.2s cubic-bezier(.2,.8,.2,1)';
  navigator.vibrate?.(10);
  layoutDrag();
  drag.raf = requestAnimationFrame(dragFrame);
}

/** Put the block under the finger and open a gap where it would land. */
function layoutDrag() {
  const { li, rows, slots, index } = drag;
  const me = slots[index];
  const bottom = slots[0]; // up next, on the floor
  const top = slots[slots.length - 1];
  // Not through the floor, not above the top of the tower; but far enough that
  // its middle passes the end blocks' middles, or a tall block could not reach the end.
  const minDy = Math.min(top.top - me.top, centre(top) - centre(me) - 1);
  const maxDy = Math.max(bottom.top + bottom.height - me.top - me.height, centre(bottom) - centre(me) + 1);
  const dy = Math.min(Math.max(drag.y + scrollY - drag.y0, minDy), maxDy);
  li.style.transform = `translateY(${dy}px) scale(1.02)`;

  // The tower is drawn bottom-up: a higher index is higher on screen.
  const mid = centre(me) + dy;
  let target = index;
  while (target + 1 < slots.length && mid < centre(slots[target + 1])) target++;
  while (target > 0 && mid > centre(slots[target - 1])) target--;

  const shift = me.height + drag.gap;
  rows.forEach((row, i) => {
    if (row === li) return;
    const s = i > index && i <= target ? shift : i < index && i >= target ? -shift : 0;
    row.style.transform = s ? `translateY(${s}px)` : '';
  });
  if (target !== drag.target) {
    drag.target = target;
    navigator.vibrate?.(8);
  }
}

/** Scroll the page while the finger is near the top or bottom of the screen. */
function dragFrame() {
  const top = topbar.getBoundingClientRect().bottom;
  const list = els.queueList.getBoundingClientRect();
  let v = 0;
  if (drag.y < top + EDGE && list.top < top) v = -(top + EDGE - drag.y) / EDGE;
  else if (drag.y > innerHeight - EDGE && list.bottom > innerHeight - EDGE) v = (drag.y - innerHeight + EDGE) / EDGE;
  if (v) {
    window.scrollBy(0, Math.max(-1, Math.min(1, v)) * 14);
    layoutDrag();
  }
  drag.raf = requestAnimationFrame(dragFrame);
}

/** Forget the drag. The blocks stay where they are, so render() animates them from there. */
function stopDrag() {
  if (!drag) return;
  cancelAnimationFrame(drag.raf);
  drag = null;
}

function dropDrag() {
  const { id, target } = drag;
  stopDrag();
  const next = S.moveItem(state, id, target);
  if (next === state) render(); // back to where it was
  else commit(next, { label: `Moved ${nameOf(id)}` });
}

function cancelDrag() {
  if (!drag) return;
  stopDrag();
  render();
}

els.queueList.addEventListener('pointerdown', (e) => {
  const grip = e.target.closest('.grip');
  if (!grip || drag || !e.isPrimary || e.button !== 0) return;
  startDrag(grip.closest('.row'), grip, e);
});

window.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pointerId) return;
  drag.y = e.clientY;
  layoutDrag();
});

window.addEventListener('pointerup', (e) => {
  if (drag && e.pointerId === drag.pointerId) dropDrag();
});

window.addEventListener('pointercancel', (e) => {
  if (drag && e.pointerId === drag.pointerId) cancelDrag();
});

window.addEventListener('blur', cancelDrag);

window.addEventListener('keydown', (e) => {
  if (drag && e.key === 'Escape') cancelDrag();
});

els.queueList.addEventListener('keydown', (e) => {
  const grip = e.target.closest('.grip');
  const step = { ArrowUp: 1, ArrowDown: -1 }[e.key]; // up the tower is towards the back of the queue
  if (!grip || !step || drag) return;
  e.preventDefault();
  const id = grip.closest('[data-id]').dataset.id;
  const index = S.queueOf(state).findIndex((i) => i.id === id);
  commit(S.moveItem(state, id, index + step), { label: `Moved ${nameOf(id)}` });
  queueRowEl(id)?.querySelector('.grip')?.focus();
});

// ---------------------------------------------------------------- pop burst

const SPARK_COLORS = ['var(--accent)', 'var(--spark)', 'var(--accent-text)'];

/** Run a throwaway animation in the effects layer, then remove the element. */
function play(el, keyframes, options) {
  els.fx.append(el);
  const anim = el.animate(keyframes, { fill: 'forwards', ...options });
  anim.onfinish = anim.oncancel = () => el.remove();
  return anim;
}

function at(el, x, y) {
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  return el;
}

/** Burst a queue row: a bright copy of it blows up and fades, a ring and sparks fly out. */
function burst(li, origin) {
  if (!li || reduceMotion.matches) return;
  const r = li.getBoundingClientRect();
  if (!r.width) return;
  const x = origin?.x ?? r.left + r.width / 2;
  const y = origin?.y ?? r.top + r.height / 2;

  const ghost = li.cloneNode(true);
  ghost.classList.add('ghost');
  ghost.removeAttribute('data-id');
  ghost.style.height = `${r.height}px`;
  // Wrapped in a copy of the list, so the copy is styled exactly like the block it replaces.
  const wrap = h('div', { class: els.queueList.className }, ghost);
  wrap.inert = true;
  Object.assign(wrap.style, {
    left: `${r.left}px`,
    top: `${r.top}px`,
    width: `${r.width}px`,
    transformOrigin: `${x - r.left}px ${y - r.top}px`,
  });
  play(wrap, [
    { transform: 'scale(1.035)', opacity: 1 },
    { transform: 'scale(1.06)', opacity: 1, offset: 0.25 },
    { transform: 'scale(1.16)', opacity: 0 },
  ], { duration: 280, easing: 'cubic-bezier(.2,.6,.3,1)' });

  // Each piece bursts out fast, then drifts, drops a little and fades.
  const OUT = 'cubic-bezier(.1,.75,.3,1)';
  play(at(h('span', { class: 'shock' }), x, y), [
    { transform: 'scale(0.1)', opacity: 1, easing: OUT },
    { transform: 'scale(0.8)', opacity: 0.7, offset: 0.5, easing: 'ease-out' },
    { transform: 'scale(1)', opacity: 0 },
  ], { duration: 600 });

  const n = 24;
  for (let i = 0; i < n; i++) {
    const angle = (i / n) * 2 * Math.PI + (Math.random() - 0.5) * 0.5;
    const dist = 55 + Math.random() * 90;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist;
    const deg = (angle * 180) / Math.PI;
    const spin = (Math.random() - 0.5) * 300;
    const bar = i % 3 === 0;
    const spark = at(h('span', { class: bar ? 'spark bar' : 'spark' }), x, y);
    spark.style.background = SPARK_COLORS[i % SPARK_COLORS.length];
    if (!bar) spark.style.width = spark.style.height = `${(5 + Math.random() * 5).toFixed(1)}px`;
    play(spark, [
      { transform: `rotate(${deg}deg) scale(1)`, opacity: 1, easing: OUT },
      { transform: `translate(${dx * 0.85}px, ${dy * 0.85}px) rotate(${deg + spin * 0.7}deg) scale(1)`, opacity: 1, offset: 0.45, easing: 'ease-in' },
      { transform: `translate(${dx}px, ${dy + 22}px) rotate(${deg + spin}deg) scale(0.2)`, opacity: 0 },
    ], { duration: 550 + Math.random() * 300 });
  }
}

// ---------------------------------------------------------------- dialogs

function openDialog(d) {
  if (!d.open) d.showModal();
}

for (const d of document.querySelectorAll('dialog')) {
  d.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) return d.close();
    if (e.target !== d) return;
    // A tap on the backdrop closes the sheet; a tap on its own padding does not.
    const r = d.getBoundingClientRect();
    const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    if (outside) d.close();
  });
}

// Item sheet --------------------------------------------------------------

let sheetItemId = null;

function openItemSheet(id) {
  const item = S.getItem(state, id);
  if (!item) return;
  sheetItemId = id;
  els.itemTitle.textContent = item.name;
  const n = item.timesDone;
  els.itemMeta.textContent = n
    ? `${n === 1 ? 'Once' : `${n} times`} so far · last done ${S.formatAgo(item.lastDone).toLowerCase()}`
    : item.vaulted ? 'In the vault · not done yet' : 'Not done yet';
  for (const b of els.itemSheet.querySelectorAll('[data-act]')) {
    const act = b.dataset.act;
    b.hidden = item.vaulted ? act === 'done' || act === 'vault' : act === 'unvault';
  }
  openDialog(els.itemSheet);
}

els.itemSheet.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const id = sheetItemId;
  els.itemSheet.close();
  switch (b.dataset.act) {
    case 'done': return doDone(id);
    case 'vault': return doVault(id);
    case 'unvault': return doUnvault(id);
    case 'delete': return doDelete(id);
    case 'rename': return openNameDialog(id);
  }
});

// Add / rename --------------------------------------------------------------

let renameId = null;

function setNameMessage(text, isError = true) {
  els.nameError.textContent = text;
  els.nameError.style.color = isError ? '' : 'var(--muted)';
}

function renderSuggestions() {
  const taken = new Set(state.items.map((i) => i.name.toLocaleLowerCase()));
  const left = S.SUGGESTIONS.filter((s) => !taken.has(s.toLocaleLowerCase()));
  els.suggestions.replaceChildren(...left.map((s) => h('button', { class: 'chip', type: 'button', 'data-name': s }, s)));
  els.suggestBox.hidden = renameId != null || left.length === 0;
}

function openNameDialog(id = null) {
  renameId = id;
  const item = id ? S.getItem(state, id) : null;
  els.nameTitle.textContent = item ? 'Rename' : 'Add muscle';
  els.nameSubmit.textContent = item ? 'Save' : 'Add';
  els.nameInput.value = item ? item.name : '';
  setNameMessage('');
  renderSuggestions();
  openDialog(els.nameDialog);
  els.nameInput.focus();
  if (item) els.nameInput.select();
}

function addFromDialog(name) {
  const res = S.addItem(state, name);
  if (res.error) return setNameMessage(res.error);
  commit(res.state, { label: `Added ${res.item.name}`, flashId: res.item.id });
  setNameMessage(`Added ${res.item.name}.`, false);
  renderSuggestions();
  return true;
}

els.nameForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (renameId) {
    const res = S.renameItem(state, renameId, els.nameInput.value);
    if (res.error) return setNameMessage(res.error);
    commit(res.state, { label: `Renamed ${nameOf(renameId)} to ${S.getItem(res.state, renameId).name}` });
    els.nameDialog.close();
    return;
  }
  // Stays open so several muscles can be added in a row.
  if (addFromDialog(els.nameInput.value)) els.nameInput.value = '';
});

els.nameInput.addEventListener('input', () => setNameMessage(''));

els.suggestions.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-name]');
  if (chip) addFromDialog(chip.dataset.name);
});

els.addBtn.addEventListener('click', () => openNameDialog());

// ---------------------------------------------------------------- toast

let toastTimer = 0;

function hideToast() {
  clearTimeout(toastTimer);
  els.toast.hidden = true;
}

function showToast(text) {
  els.toastText.textContent = text;
  els.toast.hidden = false;
  els.toast.style.animation = 'none';
  void els.toast.offsetHeight; // restart the slide-in animation
  els.toast.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 3500);
}

// ---------------------------------------------------------------- history

// The change picked in the history sheet: it and every later one would be undone.
let historyPick = null;

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function renderHistory() {
  const now = Date.now();
  els.historyEmpty.hidden = changes.length > 0;
  els.historyList.replaceChildren(
    ...changes.map((c, i) => {
      const undone = historyPick != null && i >= historyPick;
      return h('li', {},
        h('button', {
          type: 'button',
          class: `history-row${undone ? ' is-undone' : ''}${i === historyPick ? ' is-picked' : ''}`,
          'data-index': String(i),
          'aria-pressed': String(i === historyPick),
        },
        h('span', { class: 'history-label' }, c.label),
        h('span', { class: 'history-when' }, H.formatWhen(c.at, now))),
      );
    }).reverse(),
  );
  const n = historyPick == null ? 0 : changes.length - historyPick;
  els.historyGo.hidden = !n;
  els.historyGo.textContent = `Undo ${plural(n, 'change')}`;
  els.historyHint.textContent = n
    ? `Back to how things were before “${changes[historyPick].label}”.`
    : changes.length
      ? 'Pick a change to undo it, along with everything after it.'
      : '';
}

els.historyBtn.addEventListener('click', () => {
  historyPick = null;
  renderHistory();
  openDialog(els.historySheet);
  els.historyList.scrollTop = 0;
});

els.historyList.addEventListener('click', (e) => {
  const row = e.target.closest('[data-index]');
  if (!row) return;
  const i = Number(row.dataset.index);
  historyPick = historyPick === i ? null : i;
  renderHistory();
});

els.historyGo.addEventListener('click', () => {
  const res = historyPick == null ? null : H.goBack(changes, historyPick, state);
  els.historySheet.close();
  if (!res) return;
  state = res.state;
  changes = res.history;
  saveState();
  saveHistory();
  render();
  showToast(changes.at(-1).label);
});

// ---------------------------------------------------------------- menu: backup

function setMenuStatus(text) {
  els.menuStatus.textContent = text;
}

els.menuBtn.addEventListener('click', () => {
  setMenuStatus('');
  openDialog(els.menuSheet);
});

els.exportBtn.addEventListener('click', async () => {
  const data = JSON.stringify(S.toBackup(state, { version: VERSION }), null, 2);
  const filename = `gym-rotation-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([data], filename, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Gym Rotation backup' });
      setMenuStatus('Backup saved.');
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
      // fall through to a plain download
    }
  }
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  setMenuStatus('Backup downloaded.');
});

els.importBtn.addEventListener('click', () => els.importInput.click());

els.importInput.addEventListener('change', async () => {
  const file = els.importInput.files[0];
  els.importInput.value = '';
  if (!file) return;
  try {
    const next = S.normalizeState(JSON.parse(await file.text()));
    els.menuSheet.close();
    const n = next.items.length;
    commit(next, { toast: true, label: `Backup restored: ${n} muscle${n === 1 ? '' : 's'}` });
  } catch (err) {
    setMenuStatus(err instanceof SyntaxError ? 'That file is not a valid backup.' : err.message);
  }
});

// ---------------------------------------------------------------- updates (service worker)

let swReg = null;
let userAskedToUpdate = false;

function showUpdateBanner() {
  els.updateBanner.hidden = false;
}

function whenInstalled(sw) {
  return new Promise((resolve) => {
    if (sw.state === 'installed' || sw.state === 'activated') return resolve(sw.state);
    sw.addEventListener('statechange', () => {
      if (sw.state === 'installed' || sw.state === 'redundant' || sw.state === 'activated') resolve(sw.state);
    });
  });
}

async function setupServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    swReg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
  } catch {
    return; // e.g. not served over HTTPS: the app still works, just not offline
  }
  if (swReg.waiting && navigator.serviceWorker.controller) showUpdateBanner();
  swReg.addEventListener('updatefound', async () => {
    const sw = swReg.installing;
    if (!sw) return;
    if ((await whenInstalled(sw)) === 'installed' && navigator.serviceWorker.controller) showUpdateBanner();
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Only reload when the user tapped Update, not on the very first install.
    if (userAskedToUpdate) location.reload();
  });
  // Phones keep apps alive for days: look for a new version whenever it comes back to the front.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') swReg.update().catch(() => {});
  });
}

els.updateBtn.addEventListener('click', () => {
  userAskedToUpdate = true;
  els.updateBtn.disabled = true;
  if (swReg?.waiting) swReg.waiting.postMessage({ type: 'SKIP_WAITING' });
  else location.reload();
});

els.checkUpdateBtn.addEventListener('click', async () => {
  if (!swReg) return setMenuStatus('Updates work once the app is opened from its web address.');
  setMenuStatus('Checking…');
  try {
    await swReg.update();
  } catch {
    return setMenuStatus("Couldn't reach the server. Are you offline?");
  }
  const sw = swReg.installing || swReg.waiting;
  if (!sw) return setMenuStatus(`You're up to date (version ${VERSION}).`);
  setMenuStatus('Downloading the new version…');
  if ((await whenInstalled(sw)) !== 'installed') return setMenuStatus('Update failed. Try again later.');
  showUpdateBanner();
  setMenuStatus('New version ready. Tap Update at the top.');
});

// ---------------------------------------------------------------- install hint

let installPrompt = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isTouch = matchMedia('(pointer: coarse)').matches;

function renderInstallBanner() {
  let text = '';
  if (!isStandalone() && !ui.installDismissed) {
    if (installPrompt) text = 'Install Rotation on your home screen.';
    else if (isIos) text = 'Install: tap Share, then “Add to Home Screen”.';
    else if (isTouch) text = 'Install: open the browser menu and choose “Add to Home screen”.';
  }
  els.installText.textContent = text;
  els.installBtn.hidden = !installPrompt;
  els.installBanner.hidden = !text;
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  renderInstallBanner();
});

window.addEventListener('appinstalled', () => {
  installPrompt = null;
  ui.installDismissed = true;
  saveUi();
  renderInstallBanner();
});

els.installBtn.addEventListener('click', async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice.catch(() => {});
  installPrompt = null;
  renderInstallBanner();
});

els.installDismiss.addEventListener('click', () => {
  ui.installDismissed = true;
  saveUi();
  renderInstallBanner();
});

// ---------------------------------------------------------------- start

// Refresh "done today/yesterday" when the app comes back, and pick up changes from another tab.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') render();
});
window.addEventListener('storage', (e) => {
  if (e.key === HISTORY_KEY) {
    changes = loadHistory();
    if (els.historySheet.open) { historyPick = null; renderHistory(); }
    return;
  }
  if (e.key !== STATE_KEY) return;
  state = loadState();
  render();
});

els.versionText.textContent = VERSION;
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
renderInstallBanner();
render();
scrollToFloor();
setupServiceWorker();
