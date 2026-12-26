import { api, getHouseholdId } from '../db.js';
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';
import { fhConfirmDelete } from '../ui/confirmModal.js';
import { state, getActiveProfile, subscribe } from '../state.js';

const NOTE_META_KEY = 'fh_note_meta_v2';
const LISTS_KEY = 'fh_todo_lists_v1';
const SORT_KEY = 'fh_note_sort_v1';
const NOTICE_REACT_KEY = 'fh_notice_reactions_v2';
const NOTICE_EMOJIS = ['\u{1F44D}', '\u2764\uFE0F', '\u{1F525}', '\u{1F602}', '\u{1F44E}', '\u{1F4A9}'];
function getReactorKey() {
  const prof = getActiveProfile();
  return prof && prof.id ? String(prof.id) : 'shared';
}
function loadNoticeReactions() { try { return JSON.parse(localStorage.getItem(NOTICE_REACT_KEY) || '{}'); } catch { return {}; } }
function saveNoticeReactions(val) { try { localStorage.setItem(NOTICE_REACT_KEY, JSON.stringify(val)); } catch {} }
let remoteReactionsCache = null;
let remoteReactionsLoaded = false;

function getSharedProfileId() {
  const prof = getActiveProfile();
  return prof && prof.id ? String(prof.id) : null;
}

async function fetchRemoteReactions() {
  const householdId = typeof getHouseholdId === 'function' ? getHouseholdId() : null;
  if (!householdId || !api || typeof api.select !== 'function') return null;
  try {
    const rows = await api.select('item_reactions', { household_id: householdId, item_type: 'note' });
    if (!Array.isArray(rows)) return null;
    const map = {};
    for (const r of rows) {
      if (!r || !r.item_id || !r.profile_id || !r.emoji) continue;
      const nid = String(r.item_id);
      if (!map[nid]) map[nid] = {};
      map[nid][String(r.profile_id)] = String(r.emoji);
    }
    remoteReactionsCache = map;
    remoteReactionsLoaded = true;
    return map;
  } catch {
    return null;
  }
}

async function syncRemoteReaction(noteId, emoji) {
  const householdId = typeof getHouseholdId === 'function' ? getHouseholdId() : null;
  const profileId = getSharedProfileId();
  if (!householdId || !profileId || !api) return;
  try {
    if (!emoji) {
      if (typeof api.delete === 'function') {
        await api.delete('item_reactions', { household_id: householdId, item_id: String(noteId), profile_id: profileId });
      }
    } else if (typeof api.upsert === 'function') {
      await api.upsert(
        'item_reactions',
        [{ household_id: householdId, item_type: 'note', item_id: String(noteId), profile_id: profileId, emoji }],
        'household_id,item_id,profile_id'
      );
    }
  } catch {}
}
function toggleNoticeReaction(noteId, emoji) {
  const cur = loadNoticeReactions();
  const map = { ...(cur[noteId] || {}) };
  const key = getReactorKey();
  let nextEmoji = emoji;
  if (map[key] === emoji) {
    delete map[key];
    nextEmoji = null;
  } else {
    map[key] = emoji;
  }
  cur[noteId] = map;
  saveNoticeReactions(cur);
  if (remoteReactionsCache) {
    const rMap = { ...(remoteReactionsCache[noteId] || {}) };
    if (!nextEmoji) delete rMap[key];
    else rMap[key] = nextEmoji;
    remoteReactionsCache[noteId] = rMap;
  }
  void syncRemoteReaction(noteId, nextEmoji);
}

let notes = [];
let activeTab = 'todo'; // 'todo' | 'notice'
let lists = loadLocalLists();
let activeListId = lists[0]?.id || 'main';
let sortPrefs = loadSortPrefs();
let editingTitle = false;
let addingList = false;
let draftListTitle = '';
let draftListItems = [];
let selectMode = false;
let selectedIds = new Set();
let openReactPickerId = null;

function loadLocalLists() {
  try {
    const raw = JSON.parse(localStorage.getItem(LISTS_KEY) || 'null');
    if (Array.isArray(raw) && raw.length) return raw;
  } catch {}
  return [{ id: 'main', title: 'To-Do' }];
}

function saveLocalLists() {
  try {
    localStorage.setItem(LISTS_KEY, JSON.stringify(lists));
  } catch {}
}

function makeUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function toDbListId(id) {
  const hid = getHouseholdId();
  return id === 'main' ? hid : id;
}

function fromDbListId(dbId) {
  const hid = getHouseholdId();
  return dbId === hid || dbId === 'main' ? 'main' : dbId;
}

let notesRealtimeChannel = null;

function getActiveInitials() {
  const pid = state.activeProfileId;
  const profiles = Array.isArray(state.profiles) ? state.profiles : [];
  const p = profiles.find((x) => String(x.id) === String(pid));
  const raw = (p && (p.initials || p.name)) || '';
  const parts = String(raw).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function canDeleteTodoList(list) {
  if (!list) return false;
  if (!list.created_by_profile_id) return true;
  return String(list.created_by_profile_id) === String(state.activeProfileId || '');
}

async function fetchLists() {
  try {
    const hid = getHouseholdId();
    const rows = (await api(`todo_lists?household_id=eq.${hid}&select=*&order=sort_order.asc,created_at.asc`)) || [];

    if (rows.length > 0) {
      lists = rows.map((r) => ({ id: fromDbListId(r.id), title: r.title, created_by_profile_id: r.created_by_profile_id || null }));
      if (!lists.some((l) => l.id === 'main')) {
        lists.unshift({ id: 'main', title: 'To-Do' });
      }
      saveLocalLists();
      render();
      return;
    }

    // First run on a device with existing local lists: migrate them up to Supabase
    const seed = loadLocalLists();
    for (let i = 0; i < seed.length; i++) {
      const l = seed[i];
      await api('todo_lists', {
        method: 'POST',
        body: JSON.stringify({
          id: toDbListId(l.id),
          household_id: hid,
          title: l.title,
          sort_order: i
        })
      }).catch(() => {});
    }
    lists = seed;
    saveLocalLists();
    render();
  } catch (err) {
    console.warn('Could not sync todo_lists:', err);
  }
}

function loadSortPrefs() {
  try {
    return JSON.parse(localStorage.getItem(SORT_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveSortPrefs() {
  try {
    localStorage.setItem(SORT_KEY, JSON.stringify(sortPrefs));
  } catch {}
}

function getSortKey() {
  return activeTab === 'notice' ? 'notice' : activeListId;
}

function getSortDir() {
  return sortPrefs[getSortKey()] === 'oldest' ? 'oldest' : 'newest';
}

function loadMeta() {
  try {
    return JSON.parse(localStorage.getItem(NOTE_META_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveMeta(meta) {
  try {
    localStorage.setItem(NOTE_META_KEY, JSON.stringify(meta));
  } catch {}
}

function getItemListId(n, meta) {
  if (typeof n.color === 'string' && n.color.startsWith('todo:')) {
    return n.color.slice(5);
  }
  if (meta[n.id] && meta[n.id].mode) {
    return meta[n.id].mode === 'todo' ? 'main' : null;
  }
  return n.color === 'sky' ? 'main' : null;
}

function formatStamp(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

function esc(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}

function resetSelect() {
  selectMode = false;
  selectedIds.clear();
}

async function deleteByIds(ids) {
  const idSet = new Set(ids.map(String));
  await Promise.all(
    Array.from(idSet).map((id) =>
      api(`notes?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {})
    )
  );
  notes = notes.filter((x) => !idSet.has(String(x.id)));
  const cur = loadMeta();
  idSet.forEach((id) => delete cur[id]);
  saveMeta(cur);
  resetSelect();
  render();
}

function injectStyles() {
  if (document.getElementById('fhNotesModuleStyles')) return;
  const style = document.createElement('style');
  style.id = 'fhNotesModuleStyles';
  style.textContent = `
    section[data-tab="notes"] #notesList { display: none !important; }
    .fh-binder-tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-bottom: 12px;
    }
    .fh-binder-tab {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 10px 12px;
      border-radius: 12px;
      border: 1px solid var(--fh-border);
      background: var(--fh-surface-alt);
      color: var(--fh-muted);
      font-size: 0.92rem;
      font-weight: 700;
      cursor: pointer;
    }
    .fh-binder-tab.active {
      background: var(--fh-accent) !important;
      border-color: var(--fh-accent) !important;
      color: var(--fh-accent-text) !important;
    }
    .fh-binder-count {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 22px;
      height: 22px;
      padding: 0 6px;
      border-radius: 999px;
      font-size: 0.76rem;
      font-weight: 700;
      background: var(--fh-surface);
      color: var(--fh-text);
      border: 1px solid var(--fh-border);
    }
    .fh-binder-tab.active .fh-binder-count {
      background: rgba(255, 255, 255, 0.22);
      color: var(--fh-accent-text);
      border-color: transparent;
    }

    /* Binder Layout with Side File Tabs */
    .fh-binder-shell {
      display: flex;
      align-items: stretch;
      gap: 0;
    }
    .fh-binder-page {
      flex: 1;
      min-width: 0;
      padding: 12px;
      border-radius: 14px 0 14px 14px;
      border: 1px solid var(--fh-border);
      background: var(--fh-surface);
    }
    .fh-file-rail {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-top: 6px;
      margin-left: -1px;
      flex-shrink: 0;
    }
    .fh-file-tab {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 5px;
      width: 36px;
      min-height: 68px;
      padding: 10px 4px !important;
      border-radius: 0 10px 10px 0 !important;
      border: 1px solid var(--fh-border) !important;
      border-left: none !important;
      background: var(--fh-surface-alt) !important;
      color: var(--fh-muted) !important;
      font-size: 0.76rem;
      font-weight: 700;
      cursor: pointer;
    }
    .fh-file-tab-label {
      writing-mode: vertical-rl;
      text-orientation: mixed;
      max-height: 92px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .fh-file-tab.active {
      background: var(--fh-accent) !important;
      border-color: var(--fh-accent) !important;
      color: var(--fh-accent-text) !important;
      width: 40px;
    }
    .fh-file-tab-badge {
      font-size: 0.68rem;
      font-weight: 700;
      opacity: 0.9;
    }
    .fh-file-tab-add {
      min-height: 38px;
      font-size: 1.1rem;
      line-height: 1;
    }

    .fh-card-titlebar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 10px;
      flex-wrap: wrap;
    }
    .fh-card-title-left {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex: 1;
    }
    .fh-card-title-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .fh-card-title-text {
      margin: 0;
      font-size: 1rem;
      font-weight: 700;
      color: var(--fh-text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .fh-icon-btn {
      padding: 4px 8px !important;
      border-radius: 8px !important;
      font-size: 0.8rem;
      cursor: pointer;
      flex-shrink: 0;
    }
    .fh-pill-btn {
      padding: 4px 11px !important;
      border-radius: 999px !important;
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }
    .fh-pill-btn.active {
      background: var(--fh-accent) !important;
      border-color: var(--fh-accent) !important;
      color: var(--fh-accent-text) !important;
    }
    .fh-bulk-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      padding: 8px 10px;
      margin-bottom: 10px;
      border-radius: 10px;
      background: var(--fh-surface-alt);
      border: 1px solid var(--fh-border);
      font-size: 0.82rem;
    }
    .fh-bulk-left {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      color: var(--fh-muted);
      font-weight: 600;
    }
    .fh-danger-btn {
      padding: 5px 12px !important;
      border-radius: 999px !important;
      border-color: transparent !important;
      background: var(--fh-danger, #dc2626) !important;
      color: #ffffff !important;
      font-size: 0.78rem;
      font-weight: 700;
      cursor: pointer;
    }
    .fh-danger-btn:disabled {
      opacity: 0.45;
      cursor: default;
    }
    .fh-inline-bar {
      display: flex;
      gap: 6px;
      margin-bottom: 10px;
    }
    .fh-inline-bar input {
      flex: 1;
      min-width: 0;
    }

    .fh-binder-form {
      display: flex;
      gap: 8px;
      margin-bottom: 12px;
    }
    .fh-binder-form input {
      flex: 1;
      min-width: 0;
    }
    .fh-binder-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .fh-binder-empty {
      padding: 14px;
      text-align: center;
      border-radius: 12px;
      border: 1px dashed var(--fh-border);
      color: var(--fh-muted);
      font-size: 0.88rem;
    }
    .fh-binder-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 12px;
      background: var(--fh-surface-alt);
      border: 1px solid var(--fh-border);
      color: var(--fh-text);
    }
    .fh-binder-item.is-selected {
      background: var(--fh-accent-soft) !important;
      border-color: var(--fh-accent) !important;
    }
    .fh-binder-item.selectable {
      cursor: pointer;
    }
    .fh-binder-main {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      flex: 1;
      min-width: 0;
    }
    .fh-binder-check {
      width: 19px;
      height: 19px;
      margin-top: 2px;
      cursor: pointer;
      flex-shrink: 0;
    }
    .fh-binder-text {
      font-size: 0.94rem;
      font-weight: 500;
      word-break: break-word;
      color: var(--fh-text);
    }
    .fh-binder-text.done {
      text-decoration: line-through;
      color: var(--fh-muted);
      opacity: 0.7;
    }
    .fh-binder-meta {
      display: block;
      font-size: 0.74rem;
      color: var(--fh-muted);
      margin-top: 3px;
    }
    .fh-binder-del {
      padding: 5px 10px !important;
      border-radius: 8px !important;
      font-size: 0.82rem;
      font-weight: 700;
      flex-shrink: 0;
      cursor: pointer;
    }
    .fh-binder-item.has-reactions {
      position: relative;
      padding-bottom: 34px;
    }
    .fh-notice-reacts {
      position: absolute;
      right: 8px;
      bottom: 6px;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 6px;
      border-radius: 999px;
      background: var(--fh-surface);
      border: 1px solid var(--fh-border);
    }
    .fh-notice-react-btn {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 2px 6px !important;
      border-radius: 999px !important;
      border: 1px solid transparent !important;
      background: transparent !important;
      color: var(--fh-text) !important;
      font-size: 0.74rem;
      font-weight: 700;
      cursor: pointer;
      line-height: 1.1;
    }
    .fh-notice-react-trigger {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 2px 7px !important;
      border-radius: 999px !important;
      font-size: 12px !important;
      line-height: 1.1;
      opacity: 0.8;
    }
    .fh-notice-react-tray {
      position: absolute;
      right: 0;
      bottom: calc(100% + 6px);
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 6px;
      border-radius: 999px;
      background: var(--fh-surface, #fff);
      border: 1px solid var(--fh-border);
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.16);
      z-index: 25;
    }
    .fh-notice-react-tray button {
      padding: 3px 5px !important;
      border-radius: 999px !important;
      font-size: 15px !important;
      line-height: 1;
      border: 1px solid transparent !important;
      background: transparent !important;
    }
    .fh-notice-react-tray button.active {
      background: var(--fh-accent-soft) !important;
      border-color: var(--fh-accent) !important;
    }
    .fh-notice-react-btn.active {
      background: var(--fh-accent-soft) !important;
      border-color: var(--fh-accent) !important;
    }
  `;
  document.head.appendChild(style);
}

function renderItems(items, meta, isTodo) {
  if (!items.length) {
    return `<div class="fh-binder-empty">${isTodo ? 'No to-dos on this card yet.' : 'No notices posted.'}</div>`;
  }
  const noticeReacts = !isTodo ? (remoteReactionsCache || loadNoticeReactions()) : {}; if (!isTodo && !remoteReactionsLoaded) { remoteReactionsLoaded = true; void fetchRemoteReactions().then((rows) => { if (rows) render(); }); }
  return items
    .map((n) => {
      const idStr = String(n.id);
      const isDone = typeof n.done === 'boolean' ? n.done : !!(meta[n.id] && meta[n.id].done);
      const isSel = selectedIds.has(idStr);
      const stamp = formatStamp(n.created_at);

      if (selectMode) {
        return `
          <div class="fh-binder-item selectable ${isSel ? 'is-selected' : ''}" data-sel-row="${idStr}">
            <div class="fh-binder-main">
              <input type="checkbox" class="fh-binder-check" data-sel-chk="${idStr}" ${isSel ? 'checked' : ''} />
              <div>
                <div class="fh-binder-text ${isDone ? 'done' : ''}">${esc(n.text)}${isTodo && isDone ? ` <span class="fh-done-initials" style="font-size:0.72rem;font-weight:700;opacity:0.75;margin-left:4px">(${esc((meta[n.id] && meta[n.id].initials) || n.completed_by_initials || 'DONE')})</span>` : ''}</div>
                ${stamp ? `<span class="fh-binder-meta">Posted ${stamp}</span>` : ''}
              </div>
            </div>
          </div>
        `;
      }

      const reactBar = !isTodo
        ? (() => {
            const byUser = noticeReacts[idStr] || {};
            const myEmoji = byUser[getReactorKey()] || null;
            const counts = {};
            Object.values(byUser).forEach((em) => { counts[em] = (counts[em] || 0) + 1; });
            const pills = NOTICE_EMOJIS.filter((em) => counts[em] > 0)
              .map((em) => `<button type="button" class="fh-notice-react-btn ${myEmoji === em ? 'active' : ''}" data-nreact-id="${idStr}" data-nreact-emoji="${em}">${em}<span>${counts[em]}</span></button>`)
              .join('');
            const tray = openReactPickerId === idStr
              ? `<div class="fh-notice-react-tray">${NOTICE_EMOJIS.map((em) => `<button type="button" class="${myEmoji === em ? 'active' : ''}" data-nreact-id="${idStr}" data-nreact-emoji="${em}">${em}</button>`).join('')}</div>`
              : '';
            return `<div class="fh-notice-reacts" aria-label="Notice reactions">${pills}<button type="button" class="fh-notice-react-trigger" data-nreact-toggle="${idStr}" title="React">\u263A+</button>${tray}</div>`;
          })()
        : '';

      return `
        <div class="fh-binder-item ${!isTodo ? 'has-reactions' : ''}" data-nid="${idStr}">
          <div class="fh-binder-main">
            ${isTodo ? `<input type="checkbox" class="fh-binder-check" data-toggle="${idStr}" ${isDone ? 'checked' : ''} />` : ''}
            <div>
              <div class="fh-binder-text ${isDone ? 'done' : ''}">${esc(n.text)}${isTodo && isDone ? ` <span class="fh-done-initials" style="font-size:0.72rem;font-weight:700;opacity:0.75;margin-left:4px">(${esc((meta[n.id] && meta[n.id].initials) || n.completed_by_initials || 'DONE')})</span>` : ''}</div>
              ${stamp ? `<span class="fh-binder-meta">Posted ${stamp}</span>` : ''}
            </div>
          </div>
          <button type="button" class="fh-binder-del" data-del="${idStr}" title="Delete">&#10005;</button>
          ${reactBar}
        </div>
      `;
    })
    .join('');
}

function renderBulkBar(items, meta, isTodo) {
  if (selectMode) {
    const selCount = items.filter((n) => selectedIds.has(String(n.id))).length;
    const doneCount = isTodo ? items.filter((n) => meta[n.id] && meta[n.id].done).length : 0;
    return `
      <div class="fh-bulk-bar">
        <div class="fh-bulk-left">
          <button type="button" class="fh-pill-btn" id="fhSelAllBtn">All</button>
          ${isTodo && doneCount > 0 ? `<button type="button" class="fh-pill-btn" id="fhSelDoneBtn">Done (${doneCount})</button>` : ''}
          <button type="button" class="fh-pill-btn" id="fhSelNoneBtn">Clear</button>
        </div>
        <button type="button" class="fh-danger-btn" id="fhBulkDelBtn" ${selCount === 0 ? 'disabled' : ''}>
          Delete (${selCount})
        </button>
      </div>
    `;
  }

  if (isTodo) {
    const doneCount = items.filter((n) => meta[n.id] && meta[n.id].done).length;
    if (doneCount > 0) {
      return `
        <div class="fh-bulk-bar">
          <div class="fh-bulk-left">${doneCount} completed</div>
          <button type="button" class="fh-danger-btn" id="fhClearDoneBtn">Clear Completed (${doneCount})</button>
        </div>
      `;
    }
  }
  return '';
}

function render() {
  const root = document.getElementById('fhNotesModuleRoot');
  if (!root) return;

  const meta = loadMeta();
  const allTodos = notes.filter((n) => getItemListId(n, meta) !== null);
  const noticeItems = notes.filter((n) => getItemListId(n, meta) === null);

  const openTodoCount = allTodos.filter((n) => !(meta[n.id] && meta[n.id].done)).length;
  const noticeCount = noticeItems.length;

  const todoPulse = openTodoCount > 0 && activeTab !== 'todo' ? 'fh-tab-pulse' : '';
  const noticePulse = noticeCount > 0 && activeTab !== 'notice' ? 'fh-tab-pulse' : '';

  if (!lists.some((l) => l.id === activeListId)) {
    activeListId = lists[0]?.id || 'main';
  }
  const currentList = lists.find((l) => l.id === activeListId) || lists[0];
  const baseItems = activeTab === 'notice'
    ? noticeItems
    : allTodos.filter((n) => getItemListId(n, meta) === currentList.id);

  const sortDir = getSortDir();
  const visibleItems = sortDir === 'oldest' ? [...baseItems].reverse() : baseItems;
  const sortLabel = sortDir === 'oldest' ? '\u2191 Oldest' : '\u2193 Newest';

  let bodyHtml = '';

  if (activeTab === 'notice') {
    bodyHtml = `
      <div class="fh-card-titlebar">
        <div class="fh-card-title-left">
          <h3 class="fh-card-title-text">Family Notices</h3>
        </div>
        <div class="fh-card-title-actions">
          ${visibleItems.length > 1 ? `<button type="button" class="fh-pill-btn" id="fhSortToggleBtn" title="Flip list order">${sortLabel}</button>` : ''}
          ${visibleItems.length > 0 ? `<button type="button" class="fh-pill-btn ${selectMode ? 'active' : ''}" id="fhToggleSelectBtn">${selectMode ? 'Done' : 'Select'}</button>` : ''}
        </div>
      </div>
      ${renderBulkBar(visibleItems, meta, false)}
      <form class="fh-binder-form" id="fhBinderForm">
        <input type="text" id="fhBinderInput" placeholder="Post a family notice..." autocomplete="off" />
        <button type="submit" class="primary">Post</button>
      </form>
      <div class="fh-binder-list">${renderItems(visibleItems, meta, false)}</div>
    `;
  } else {
    const railTabs = lists
      .map((l) => {
        const count = allTodos.filter((n) => getItemListId(n, meta) === l.id && !(meta[n.id] && meta[n.id].done)).length;
        const isAct = l.id === currentList.id;
        const pulse = !isAct && count > 0 ? 'fh-tab-pulse' : '';
        return `
          <button type="button" class="fh-file-tab ${isAct ? 'active' : ''} ${pulse}" data-pick-list="${esc(l.id)}" title="${esc(l.title)}">
            <span class="fh-file-tab-label">${esc(l.title)}</span>
            ${count > 0 ? `<span class="fh-file-tab-badge">${count}</span>` : ''}
          </button>
        `;
      })
      .join('');

    const titleBarHtml = editingTitle
      ? `
        <form class="fh-inline-bar" id="fhRenameListForm">
          <input type="text" id="fhRenameListInput" value="${esc(currentList.title)}" placeholder="Card title (default: To-Do)" maxlength="28" autocomplete="off" />
          <button type="submit" class="primary">Save</button>
          <button type="button" id="fhCancelRenameBtn">Cancel</button>
        </form>
      `
      : `
        <div class="fh-card-titlebar">
          <div class="fh-card-title-left">
            <h3 class="fh-card-title-text">${esc(currentList.title)}</h3>
            <button type="button" class="fh-icon-btn" id="fhEditTitleBtn" title="Rename this card">&#9999;&#65039;</button>
          </div>
          <div class="fh-card-title-actions">
            ${visibleItems.length > 1 ? `<button type="button" class="fh-pill-btn" id="fhSortToggleBtn" title="Flip list order">${sortLabel}</button>` : ''}
            ${visibleItems.length > 0 ? `<button type="button" class="fh-pill-btn ${selectMode ? 'active' : ''}" id="fhToggleSelectBtn">${selectMode ? 'Done' : 'Select'}</button>` : ''}
            ${currentList.id !== 'main' && canDeleteTodoList(currentList) ? `<button type="button" class="fh-icon-btn" id="fhDeleteListBtn" title="Delete this To-Do card">&#128465;&#65039;</button>` : ''}
          </div>
        </div>
      `;

    const addListHtml = addingList
      ? `
        <div class="fh-new-list-builder" style="padding:10px;margin-bottom:10px;border:1px solid var(--fh-border,#cbd5e1);border-radius:10px;background:var(--fh-surface-alt,#f8fafc)">
          <div style="font-size:0.8rem;font-weight:700;margin-bottom:6px">New To-Do List</div>
          <input type="text" id="fhNewListInput" value="${esc(draftListTitle)}" placeholder="List title (e.g. Garage, Half Bath)" maxlength="28" autocomplete="off" style="width:100%;margin-bottom:8px" />
          <div class="fh-inline-bar" style="margin-bottom:8px">
            <input type="text" id="fhDraftItemInput" placeholder="Add an item to this list..." autocomplete="off" />
            <button type="button" id="fhAddDraftItemBtn">Add</button>
          </div>
          ${draftListItems.length ? `
            <ul style="margin:0 0 8px 0;padding-left:18px;font-size:0.88rem">
              ${draftListItems.map((txt, idx) => `
                <li style="margin-bottom:4px;display:flex;align-items:center;justify-content:space-between;gap:8px">
                  <span>${esc(txt)}</span>
                  <button type="button" data-rm-draft="${idx}" style="padding:2px 6px;font-size:0.75rem">&#10005;</button>
                </li>
              `).join('')}
            </ul>
          ` : '<div style="font-size:0.78rem;color:var(--fh-muted,#64748b);margin-bottom:8px">Add items above, then tap Save &amp; Notify to alert the family once.</div>'}
          <div style="display:flex;gap:8px;justify-content:flex-end">
            <button type="button" id="fhCancelAddListBtn">Cancel</button>
            <button type="button" class="primary" id="fhSaveNewListBtn">Save &amp; Notify</button>
          </div>
        </div>
      `
      : '';

    bodyHtml = `
      <div class="fh-binder-shell">
        <div class="fh-binder-page">
          ${addListHtml}
          ${titleBarHtml}
          ${renderBulkBar(visibleItems, meta, true)}
          <form class="fh-binder-form" id="fhBinderForm">
            <input type="text" id="fhBinderInput" placeholder="Add to ${esc(currentList.title)}..." autocomplete="off" />
            <button type="submit" class="primary">Post</button>
          </form>
          <div class="fh-binder-list">${renderItems(visibleItems, meta, true)}</div>
        </div>
        <div class="fh-file-rail" aria-label="To-Do Cards">
          ${railTabs}
          <button type="button" class="fh-file-tab fh-file-tab-add" id="fhAddListTabBtn" title="Add new To-Do card">+</button>
        </div>
      </div>
    `;
  }

  root.innerHTML = `
    <div class="fh-binder-tabs" role="tablist">
      <button type="button" role="tab" class="fh-binder-tab ${activeTab === 'todo' ? 'active' : ''} ${todoPulse}" data-tab-pick="todo">
        <span>To-Do</span>
        <span class="fh-binder-count">${openTodoCount}</span>
      </button>
      <button type="button" role="tab" class="fh-binder-tab ${activeTab === 'notice' ? 'active' : ''} ${noticePulse}" data-tab-pick="notice">
        <span>Notice</span>
        <span class="fh-binder-count">${noticeCount}</span>
      </button>
    </div>
    ${bodyHtml}
  `;

  root.querySelectorAll('[data-tab-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tabPick;
      editingTitle = false;
      addingList = false;
      resetSelect();
      render();
    });
  });

  root.querySelectorAll('[data-pick-list]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeListId = btn.dataset.pickList;
      editingTitle = false;
      addingList = false;
      resetSelect();
      render();
    });
  });

  const sortBtn = root.querySelector('#fhSortToggleBtn');
  if (sortBtn) {
    sortBtn.addEventListener('click', () => {
      const key = getSortKey();
      sortPrefs[key] = getSortDir() === 'oldest' ? 'newest' : 'oldest';
      saveSortPrefs();
      render();
    });
  }

  const toggleSelBtn = root.querySelector('#fhToggleSelectBtn');
  if (toggleSelBtn) {
    toggleSelBtn.addEventListener('click', () => {
      if (selectMode) resetSelect();
      else {
        selectMode = true;
        selectedIds.clear();
      }
      render();
    });
  }

  const clearDoneBtn = root.querySelector('#fhClearDoneBtn');
  if (clearDoneBtn) {
    clearDoneBtn.addEventListener('click', async () => {
      const doneIds = visibleItems.filter((n) => meta[n.id] && meta[n.id].done).map((n) => String(n.id));
      if (!doneIds.length) return;
      const ok = await fhConfirmDelete(`Delete ${doneIds.length} completed item${doneIds.length === 1 ? '' : 's'}?`, 'Delete?');
      if (!ok) return;
      await deleteByIds(doneIds);
    });
  }

  const selAllBtn = root.querySelector('#fhSelAllBtn');
  if (selAllBtn) {
    selAllBtn.addEventListener('click', () => {
      visibleItems.forEach((n) => selectedIds.add(String(n.id)));
      render();
    });
  }

  const selDoneBtn = root.querySelector('#fhSelDoneBtn');
  if (selDoneBtn) {
    selDoneBtn.addEventListener('click', () => {
      selectedIds.clear();
      visibleItems.filter((n) => meta[n.id] && meta[n.id].done).forEach((n) => selectedIds.add(String(n.id)));
      render();
    });
  }

  const selNoneBtn = root.querySelector('#fhSelNoneBtn');
  if (selNoneBtn) {
    selNoneBtn.addEventListener('click', () => {
      selectedIds.clear();
      render();
    });
  }

  const bulkDelBtn = root.querySelector('#fhBulkDelBtn');
  if (bulkDelBtn) {
    bulkDelBtn.addEventListener('click', async () => {
      const ids = visibleItems.map((n) => String(n.id)).filter((id) => selectedIds.has(id));
      if (!ids.length) return;
      const ok = await fhConfirmDelete(`Delete ${ids.length} selected item${ids.length === 1 ? '' : 's'}?`, 'Delete?');
      if (!ok) return;
      await deleteByIds(ids);
    });
  }

  root.querySelectorAll('[data-sel-row]').forEach((row) => {
    row.addEventListener('click', (e) => {
      const id = row.dataset.selRow;
      if (e.target.matches('[data-sel-chk]')) {
        if (e.target.checked) selectedIds.add(id);
        else selectedIds.delete(id);
      } else {
        if (selectedIds.has(id)) selectedIds.delete(id);
        else selectedIds.add(id);
      }
      render();
    });
  });

  const addTabBtn = root.querySelector('#fhAddListTabBtn');
  if (addTabBtn) {
    addTabBtn.addEventListener('click', () => {
      addingList = !addingList;
      editingTitle = false;
      resetSelect();
      render();
      const inp = root.querySelector('#fhNewListInput');
      if (inp) inp.focus();
    });
  }

  const saveNewListBtn = root.querySelector('#fhSaveNewListBtn');
  if (saveNewListBtn) {
    const titleInp = root.querySelector('#fhNewListInput');
    const itemInp = root.querySelector('#fhDraftItemInput');
    const addDraftItem = () => {
      if (!itemInp) return;
      const val = itemInp.value.trim();
      if (!val) return;
      draftListTitle = titleInp ? titleInp.value : draftListTitle;
      draftListItems.push(val);
      render();
      const nextInp = root.querySelector('#fhDraftItemInput');
      if (nextInp) nextInp.focus();
    };
    titleInp?.addEventListener('input', () => { draftListTitle = titleInp.value; });
    root.querySelector('#fhAddDraftItemBtn')?.addEventListener('click', addDraftItem);
    itemInp?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addDraftItem();
      }
    });
    root.querySelectorAll('[data-rm-draft]').forEach((btn) => {
      btn.addEventListener('click', () => {
        draftListTitle = titleInp ? titleInp.value : draftListTitle;
        draftListItems.splice(Number(btn.dataset.rmDraft), 1);
        render();
      });
    });
    root.querySelector('#fhCancelAddListBtn')?.addEventListener('click', () => {
      addingList = false;
      draftListTitle = '';
      draftListItems = [];
      render();
    });
    saveNewListBtn.addEventListener('click', async () => {
      const name = (titleInp ? titleInp.value : draftListTitle).trim();
      if (!name) {
        alert('Please enter a list title first.');
        if (titleInp) titleInp.focus();
        return;
      }
      const pendingItem = itemInp ? itemInp.value.trim() : '';
      const itemsToSave = pendingItem ? [...draftListItems, pendingItem] : [...draftListItems];
      const id = makeUuid();
      const sortOrder = lists.length;
      const hid = getHouseholdId();
      const creatorId = getSharedProfileId();
      lists.push({ id, title: name });
      saveLocalLists();
      activeListId = id;
      addingList = false;
      draftListTitle = '';
      draftListItems = [];
      render();

      await api('todo_lists', {
        method: 'POST',
        body: JSON.stringify({
          id,
          household_id: hid,
          title: name,
          sort_order: sortOrder,
          created_by_profile_id: creatorId
        })
      }).catch((err) => console.warn('Could not save new list:', err));

      for (const text of itemsToSave) {
        try {
          const rows = await api('notes', {
            method: 'POST',
            body: JSON.stringify({
              household_id: hid,
              text,
              color: `todo:${id}`,
              author_profile_id: null
            })
          });
          if (rows && rows[0]) {
            const cur = loadMeta();
            cur[rows[0].id] = { mode: 'todo', done: false };
            saveMeta(cur);
            notes.unshift(rows[0]);
          }
        } catch (err) {
          console.warn('Could not save draft item:', err);
        }
      }
      render();
    });
  }

  const editTitleBtn = root.querySelector('#fhEditTitleBtn');
  if (editTitleBtn) {
    editTitleBtn.addEventListener('click', () => {
      editingTitle = true;
      addingList = false;
      resetSelect();
      render();
      const inp = root.querySelector('#fhRenameListInput');
      if (inp) {
        inp.focus();
        inp.select();
      }
    });
  }

  const renameForm = root.querySelector('#fhRenameListForm');
  if (renameForm) {
    renameForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = root.querySelector('#fhRenameListInput').value.trim();
      const nextTitle = raw || (currentList.id === 'main' ? 'To-Do' : currentList.title);
      currentList.title = nextTitle;
      saveLocalLists();
      editingTitle = false;
      render();
      const dbId = toDbListId(currentList.id);
      const sortOrder = Math.max(0, lists.findIndex((l) => l.id === currentList.id));
      await api('todo_lists?on_conflict=id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({
          id: dbId,
          household_id: getHouseholdId(),
          title: nextTitle,
          sort_order: sortOrder
        })
      }).catch((err) => console.warn('Could not rename list:', err));
    });
    root.querySelector('#fhCancelRenameBtn').addEventListener('click', () => {
      editingTitle = false;
      render();
    });
  }

  const delListBtn = root.querySelector('#fhDeleteListBtn');
  if (delListBtn) {
    delListBtn.addEventListener('click', async () => {
      if (!canDeleteTodoList(currentList)) return;
      const ok = await fhConfirmDelete(`Delete the "${currentList.title}" card and all items on it?`, 'Delete?');
      if (!ok) return;
      const targetId = currentList.id;
      const toDelete = notes.filter((n) => getItemListId(n, meta) === targetId).map((n) => String(n.id));
      lists = lists.filter((l) => l.id !== targetId);
      saveLocalLists();
      activeListId = lists[0]?.id || 'main';
      await api(`todo_lists?id=eq.${encodeURIComponent(toDbListId(targetId))}`, { method: 'DELETE' }).catch(() => {});
      await deleteByIds(toDelete);
    });
  }

  const form = root.querySelector('#fhBinderForm');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = root.querySelector('#fhBinderInput');
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      const color = activeTab === 'notice' ? 'amber' : activeListId === 'main' ? 'sky' : `todo:${activeListId}`;
      try {
        const rows = await api('notes', {
          method: 'POST',
          body: JSON.stringify({
            household_id: getHouseholdId(),
            text,
            color,
            author_profile_id: activeTab === 'notice' ? getSharedProfileId() : null
          })
        });
        if (rows && rows[0]) {
          const cur = loadMeta();
          cur[rows[0].id] = { mode: activeTab, done: false };
          saveMeta(cur);
          notes.unshift(rows[0]);
          render();
        }
      } catch (err) {
        alert('Could not save item: ' + err.message);
      }
    });
  }

  root.querySelectorAll('[data-toggle]').forEach((chk) => {
    chk.addEventListener('change', () => {
      const id = chk.dataset.toggle;
      const cur = loadMeta();
      const initials = chk.checked ? getActiveInitials() : null;
      cur[id] = { ...(cur[id] || { mode: 'todo' }), done: chk.checked, initials };
      const targetNote = notes.find((x) => String(x.id) === String(id));
      if (targetNote) {
        targetNote.done = chk.checked;
        targetNote.completed_by_initials = initials;
        targetNote.completed_by_profile_id = (chk.checked && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(state.activeProfileId || "")) ? state.activeProfileId : null);
      }
      api(`notes?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          done: chk.checked,
          completed_by_initials: initials,
          completed_by_profile_id: (chk.checked && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(state.activeProfileId || "")) ? state.activeProfileId : null),
        }),
      }).catch((err) => console.warn('Could not persist todo check:', err));
      saveMeta(cur);
      render();
    });
  });

  root.querySelectorAll('[data-nreact-toggle]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.nreactToggle;
      openReactPickerId = openReactPickerId === id ? null : id;
      render();
    });
  });

  root.querySelectorAll('[data-nreact-emoji]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleNoticeReaction(btn.dataset.nreactId, btn.dataset.nreactEmoji);
      openReactPickerId = null;
      render();
    });
  });

  root.querySelectorAll('[data-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.del;
      const item = notes.find((x) => String(x.id) === String(id));
      const label = item ? item.text : 'this item';
      const ok = await fhConfirmDelete(`Delete "${label}"?`, 'Delete?');
      if (!ok) return;
      await deleteByIds([id]);
    });
  });
}

async function fetchNotes() {
  try {
    const hid = getHouseholdId();
    notes = (await api(`notes?household_id=eq.${hid}&select=*&order=created_at.desc`)) || [];
    const metaCur = loadMeta();
    let metaDirty = false;
    for (const row of notes) {
      if (row && typeof row.done === 'boolean') {
        const prev = metaCur[row.id] || {};
        const nextInit = row.completed_by_initials || null;
        if (prev.done !== row.done || prev.initials !== nextInit) {
          metaCur[row.id] = { ...prev, done: row.done, initials: nextInit };
          metaDirty = true;
        }
      }
    }
    if (metaDirty) saveMeta(metaCur);
    render();
  } catch (err) {
    console.warn('Could not load notes:', err);
  }
}

let notesRealtimeSocket = null;
let notesRealtimeHeartbeat = null;
let notesRealtimeReconnectTimer = null;

function subscribeNotesRealtime() {
  if (notesRealtimeSocket && (notesRealtimeSocket.readyState === WebSocket.OPEN || notesRealtimeSocket.readyState === WebSocket.CONNECTING)) {
    return;
  }
  const hid = getHouseholdId();
  const wsUrl = SUPABASE_URL.replace(/^https:\/\//i, 'wss://') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(SUPABASE_KEY) + '&vsn=1.0.0';
  let refCounter = 1;
  const nextRef = () => String(refCounter++);

  try {
    const ws = new WebSocket(wsUrl);
    notesRealtimeSocket = ws;

    ws.addEventListener('open', () => {
      const joinTopic = (topic, table) => {
        ws.send(JSON.stringify({
          topic,
          event: 'phx_join',
          payload: {
            config: {
              broadcast: { self: false },
              presence: { key: '' },
              postgres_changes: [
                { event: '*', schema: 'public', table, filter: `household_id=eq.${hid}` }
              ]
            }
          },
          ref: nextRef()
        }));
      };
      joinTopic(`realtime:public:notes:${hid}`, 'notes');
      joinTopic(`realtime:public:todo_lists:${hid}`, 'todo_lists');

      clearInterval(notesRealtimeHeartbeat);
      notesRealtimeHeartbeat = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: nextRef() }));
        }
      }, 25000);
    });

    ws.addEventListener('message', (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.event !== 'postgres_changes') return;
        const table = msg.payload && msg.payload.data && msg.payload.data.table;
        if (table === 'todo_lists') {
          void fetchLists();
        } else {
          void fetchNotes();
        }
      } catch {}
    });

    const scheduleReconnect = () => {
      clearInterval(notesRealtimeHeartbeat);
      notesRealtimeSocket = null;
      clearTimeout(notesRealtimeReconnectTimer);
      notesRealtimeReconnectTimer = setTimeout(() => subscribeNotesRealtime(), 4000);
    };

    ws.addEventListener('close', scheduleReconnect);
    ws.addEventListener('error', scheduleReconnect);
  } catch (err) {
    console.warn('Realtime WebSocket failed:', err);
  }
}
export function initNotesModule() {
  window.renderNotes = () => {};
  const section = document.querySelector('section[data-tab="notes"]');
  if (!section) return;

  injectStyles();

  section.innerHTML = `
    <div id="fhNotesModuleRoot"></div>
    <div id="notesList" style="display:none"></div>
  `;

  render();
  fetchLists();
  fetchNotes();
  subscribeNotesRealtime();
  let lastProfileId = state.activeProfileId;
  subscribe(() => {
    if (state.activeProfileId !== lastProfileId) {
      lastProfileId = state.activeProfileId;
      render();
    }
  });
}



