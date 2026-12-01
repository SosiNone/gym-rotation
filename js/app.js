import { VERSION } from './version.js';
import * as S from './store.js';

const STATE_KEY = 'gym-rotation/state';
const UI_KEY = 'gym-rotation/ui';

const $ = (id) => document.getElementById(id);
const els = Object.fromEntries(
  [
    'queueList', 'queueCount', 'emptyQueue', 'floor', 'vaultSection', 'vaultList', 'vaultCount',
    'addBtn', 'menuBtn', 'toast', 'toastText', 'toastUndo',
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
const ui = loadUi();

/** Replace the state, save it, redraw, and offer an undo when there is a message. */
function commit(next, { message, flashId } = {}) {
  if (next === state) return;
  const prev = state;
  state = next;
  saveState();
  render({ flashId });
  askPersistentStorage();
  if (message) {
    showToast(message, () => {
      state = prev;
      saveState();
      render();
    });
  }
}

// ---------------------------------------------------------------- rendering

const ICON_CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const ICON_MORE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';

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

function doneText(item, now) {
  return item.lastDone == null ? 'Not done yet' : `Done ${S.formatAgo(item.lastDone, now).toLowerCase()}`;
}

function queueRow(item, index, now) {
  const isNext = index === 0;
  const meta = isNext
    ? h('span', { class: 'meta' }, h('b', {}, 'Up next'), ` · ${doneText(item, now)}`)
    : h('span', { class: 'meta' }, doneText(item, now));
  return h(
    'li',
    { class: isNext ? 'row is-next' : 'row', 'data-id': item.id },
    h(
      'button',
      { class: 'row-main', type: 'button', 'data-action': 'open' },
      h('span', { class: 'pos' }, String(index + 1)),
      h('span', { class: 'row-text' }, h('span', { class: 'name' }, item.name), meta),
    ),
    moreButton(item),
    h(
      'button',
      { class: 'done-btn', type: 'button', 'data-action': 'done', 'aria-label': `Mark ${item.name} done` },
      icon(ICON_CHECK),
    ),
  );
}

function vaultRow(item, now) {
  return h(
    'li',
    { class: 'row', 'data-id': item.id },
    h(
      'button',
      { class: 'row-main', type: 'button', 'data-action': 'open' },
      h('span', { class: 'row-text' }, h('span', { class: 'name' }, item.name), h('span', { class: 'meta' }, doneText(item, now))),
    ),
    moreButton(item),
    h('button', { class: 'pill-btn', type: 'button', 'data-action': 'unvault' }, 'Unvault'),
  );
}

let firstRender = true;

function render({ flashId } = {}) {
  // Remember where rows and the floor were, so moves can be animated (FLIP).
  const before = new Map();
  for (const li of els.queueList.children) before.set(li.dataset.id, li.getBoundingClientRect().top);
  const floorTop = els.floor.getBoundingClientRect().top;

  const now = Date.now();
  const queue = S.queueOf(state);
  const vault = S.vaultOf(state);

  els.queueList.replaceChildren(...queue.map((item, i) => queueRow(item, i, now)));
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

  if (!reduceMotion.matches) animateTower(before, firstRender);
  firstRender = false;
  if (flashId) {
    els.queueList.querySelector(`[data-id="${CSS.escape(flashId)}"]`)?.classList.add('flash');
  }
}

/** Blocks that lost the block under them fall and land; a finished block is lifted to the top. */
function animateTower(before, isFirst) {
  for (const li of els.queueList.children) {
    const top = before.get(li.dataset.id);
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

function doDone(id) {
  const name = nameOf(id);
  commit(S.completeItem(state, id), { message: `${name} done`, flashId: id });
  navigator.vibrate?.(15);
}

function doVault(id) {
  const name = nameOf(id);
  commit(S.vaultItem(state, id), { message: `${name} vaulted` });
}

function doUnvault(id) {
  const name = nameOf(id);
  commit(S.unvaultItem(state, id), { message: `${name} back in the queue`, flashId: id });
}

function doDelete(id) {
  const name = nameOf(id);
  commit(S.deleteItem(state, id), { message: `${name} deleted` });
}

els.queueList.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const id = btn.closest('[data-id]').dataset.id;
  if (btn.dataset.action === 'done') doDone(id);
  else openItemSheet(id);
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
  commit(res.state, { flashId: res.item.id });
  setNameMessage(`Added ${res.item.name}.`, false);
  renderSuggestions();
  return true;
}

els.nameForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (renameId) {
    const res = S.renameItem(state, renameId, els.nameInput.value);
    if (res.error) return setNameMessage(res.error);
    commit(res.state);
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
let undoFn = null;

function hideToast() {
  clearTimeout(toastTimer);
  els.toast.hidden = true;
  undoFn = null;
}

function showToast(text, onUndo = null) {
  els.toastText.textContent = text;
  els.toastUndo.hidden = !onUndo;
  undoFn = onUndo;
  els.toast.hidden = false;
  els.toast.style.animation = 'none';
  void els.toast.offsetHeight; // restart the slide-in animation
  els.toast.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, onUndo ? 6000 : 3500);
}

els.toastUndo.addEventListener('click', () => {
  const fn = undoFn;
  hideToast();
  fn?.();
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
    commit(next, { message: `Backup restored: ${n} muscle${n === 1 ? '' : 's'}` });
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
