import { api, getHouseholdId } from '../db.js';
import { fhConfirmDelete } from '../ui/confirmModal.js';

const SORT_KEY = 'fh_groc_sort_v1';

let items = [];
let sortDir = loadSort();
let selectMode = false;
let selectedIds = new Set();

function loadSort() {
  try {
    return localStorage.getItem(SORT_KEY) === 'oldest' ? 'oldest' : 'newest';
  } catch {
    return 'newest';
  }
}

function saveSort(dir) {
  sortDir = dir;
  try {
    localStorage.setItem(SORT_KEY, dir);
  } catch {}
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
      api(`groceries?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {})
    )
  );
  items = items.filter((x) => !idSet.has(String(x.id)));
  resetSelect();
  render();
}

function injectStyles() {
  if (document.getElementById('fhGroceriesModuleStyles')) return;
  const style = document.createElement('style');
  style.id = 'fhGroceriesModuleStyles';
  style.textContent = `
    section[data-tab="groceries"] #groceryList, section[data-tab="groceries"] .fh-groc-select-btn, section[data-tab="groceries"] .fh-groc-bulk-bar, section[data-tab="groceries"] .fh-groc-bulk-list { display: none !important; }
    .fh-groc-headbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 10px;
    }
    .fh-groc-headbar h2 {
      margin: 0;
      font-size: 1.15rem;
    }
    .fh-groc-actions {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .fh-groc-pill {
      padding: 4px 11px !important;
      border-radius: 999px !important;
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }
    .fh-groc-pill.active {
      background: var(--fh-accent) !important;
      border-color: var(--fh-accent) !important;
      color: var(--fh-accent-text) !important;
    }
    .fh-groc-bulk {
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
    .fh-groc-bulk-left {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      color: var(--fh-muted);
      font-weight: 600;
    }
    .fh-groc-danger {
      padding: 5px 12px !important;
      border-radius: 999px !important;
      border-color: transparent !important;
      background: var(--fh-danger, #dc2626) !important;
      color: #ffffff !important;
      font-size: 0.78rem;
      font-weight: 700;
      cursor: pointer;
    }
    .fh-groc-danger:disabled {
      opacity: 0.45;
      cursor: default;
    }
    .fh-groc-form {
      display: flex;
      gap: 8px;
      margin-bottom: 12px;
    }
    .fh-groc-form input {
      flex: 1;
      min-width: 0;
    }
    .fh-groc-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .fh-groc-empty {
      padding: 14px;
      text-align: center;
      border-radius: 12px;
      border: 1px dashed var(--fh-border);
      color: var(--fh-muted);
      font-size: 0.88rem;
    }
    .fh-groc-row {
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
    .fh-groc-row.selectable { cursor: pointer; }
    .fh-groc-row.is-selected {
      background: var(--fh-accent-soft) !important;
      border-color: var(--fh-accent) !important;
    }
    .fh-groc-main {
      display: flex;
      align-items: center;
      gap: 10px;
      flex: 1;
      min-width: 0;
    }
    .fh-groc-check {
      width: 19px;
      height: 19px;
      cursor: pointer;
      flex-shrink: 0;
    }
    .fh-groc-text {
      font-size: 0.94rem;
      font-weight: 500;
      word-break: break-word;
      color: var(--fh-text);
    }
    .fh-groc-text.done {
      text-decoration: line-through;
      color: var(--fh-muted);
      opacity: 0.65;
    }
    .fh-groc-del {
      padding: 5px 10px !important;
      border-radius: 8px !important;
      font-size: 0.82rem;
      font-weight: 700;
      flex-shrink: 0;
      cursor: pointer;
    }
  `;
  document.head.appendChild(style);
}

function render() {
  const root = document.getElementById('fhGroceriesModuleRoot');
  if (!root) return;

  const visible = sortDir === 'oldest' ? [...items].reverse() : items;
  const sortLabel = sortDir === 'oldest' ? '↑ Oldest' : '↓ Newest';
  const checkedCount = visible.filter((g) => g.checked).length;

  let bulkHtml = '';
  if (selectMode) {
    const selCount = visible.filter((g) => selectedIds.has(String(g.id))).length;
    bulkHtml = `
      <div class="fh-groc-bulk">
        <div class="fh-groc-bulk-left">
          <button type="button" class="fh-groc-pill" id="fhGrocSelAll">All</button>
          ${checkedCount > 0 ? `<button type="button" class="fh-groc-pill" id="fhGrocSelDone">Checked (${checkedCount})</button>` : ''}
          <button type="button" class="fh-groc-pill" id="fhGrocSelNone">Clear</button>
        </div>
        <button type="button" class="fh-groc-danger" id="fhGrocBulkDel" ${selCount === 0 ? 'disabled' : ''}>
          Delete (${selCount})
        </button>
      </div>
    `;
  } else if (checkedCount > 0) {
    bulkHtml = `
      <div class="fh-groc-bulk">
        <div class="fh-groc-bulk-left">${checkedCount} checked off</div>
        <button type="button" class="fh-groc-danger" id="fhGrocClearDone">Clear Checked (${checkedCount})</button>
      </div>
    `;
  }

  const listHtml = visible.length
    ? visible
        .map((g) => {
          const idStr = String(g.id);
          const isSel = selectedIds.has(idStr);
          if (selectMode) {
            return `
              <div class="fh-groc-row selectable ${isSel ? 'is-selected' : ''}" data-gsel-row="${idStr}">
                <div class="fh-groc-main">
                  <input type="checkbox" class="fh-groc-check" data-gsel-chk="${idStr}" ${isSel ? 'checked' : ''} />
                  <span class="fh-groc-text ${g.checked ? 'done' : ''}">${esc(g.item)}</span>
                </div>
              </div>
            `;
          }
          return `
            <div class="fh-groc-row" data-gid="${idStr}">
              <div class="fh-groc-main">
                <input type="checkbox" class="fh-groc-check" data-gtoggle="${idStr}" ${g.checked ? 'checked' : ''} />
                <span class="fh-groc-text ${g.checked ? 'done' : ''}">${esc(g.item)}</span>
              </div>
              <button type="button" class="fh-groc-del" data-gdel="${idStr}" title="Delete">✕</button>
            </div>
          `;
        })
        .join('')
    : `<div class="fh-groc-empty">Nothing on the list right now.</div>`;

  root.innerHTML = `
    <div class="fh-groc-headbar">
      <h2>Running Low / Need</h2>
      <div class="fh-groc-actions">
        ${visible.length > 0 ? `<button type="button" class="fh-groc-pill ${selectMode ? 'active' : ''}" id="fhGrocSelectBtn">${selectMode ? 'Done' : 'Select'}</button>` : ''}
      </div>
    </div>
    ${bulkHtml}
    <form class="fh-groc-form" id="fhGrocForm">
      <input type="text" id="fhGrocInput" placeholder="Add item we're low on..." autocomplete="off" />
      <button type="submit" class="primary">Add</button>
    </form>
    <div class="fh-groc-list">${listHtml}</div>
  `;

  const sortBtn = root.querySelector('#fhGrocSortBtn');
  if (sortBtn) {
    sortBtn.addEventListener('click', () => {
      saveSort(sortDir === 'oldest' ? 'newest' : 'oldest');
      render();
    });
  }

  const selBtn = root.querySelector('#fhGrocSelectBtn');
  if (selBtn) {
    selBtn.addEventListener('click', () => {
      if (selectMode) resetSelect();
      else {
        selectMode = true;
        selectedIds.clear();
      }
      render();
    });
  }

  const clearDoneBtn = root.querySelector('#fhGrocClearDone');
  if (clearDoneBtn) {
    clearDoneBtn.addEventListener('click', async () => {
      const doneIds = visible.filter((g) => g.checked).map((g) => String(g.id));
      if (!doneIds.length) return;
      const ok = await fhConfirmDelete(`Delete ${doneIds.length} checked item${doneIds.length === 1 ? '' : 's'}?`, 'Delete?');
      if (!ok) return;
      await deleteByIds(doneIds);
    });
  }

  const selAll = root.querySelector('#fhGrocSelAll');
  if (selAll) {
    selAll.addEventListener('click', () => {
      visible.forEach((g) => selectedIds.add(String(g.id)));
      render();
    });
  }

  const selDone = root.querySelector('#fhGrocSelDone');
  if (selDone) {
    selDone.addEventListener('click', () => {
      selectedIds.clear();
      visible.filter((g) => g.checked).forEach((g) => selectedIds.add(String(g.id)));
      render();
    });
  }

  const selNone = root.querySelector('#fhGrocSelNone');
  if (selNone) {
    selNone.addEventListener('click', () => {
      selectedIds.clear();
      render();
    });
  }

  const bulkDel = root.querySelector('#fhGrocBulkDel');
  if (bulkDel) {
    bulkDel.addEventListener('click', async () => {
      const ids = visible.map((g) => String(g.id)).filter((id) => selectedIds.has(id));
      if (!ids.length) return;
      const ok = await fhConfirmDelete(`Delete ${ids.length} selected item${ids.length === 1 ? '' : 's'}?`, 'Delete?');
      if (!ok) return;
      await deleteByIds(ids);
    });
  }

  root.querySelectorAll('[data-gsel-row]').forEach((row) => {
    row.addEventListener('click', (e) => {
      const id = row.dataset.gselRow;
      if (e.target.matches('[data-gsel-chk]')) {
        if (e.target.checked) selectedIds.add(id);
        else selectedIds.delete(id);
      } else {
        if (selectedIds.has(id)) selectedIds.delete(id);
        else selectedIds.add(id);
      }
      render();
    });
  });

  root.querySelector('#fhGrocForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const inp = root.querySelector('#fhGrocInput');
    const item = inp.value.trim();
    if (!item) return;
    inp.value = '';
    try {
      const rows = await api('groceries', {
        method: 'POST',
        body: JSON.stringify({
          household_id: getHouseholdId(),
          item,
          category: 'Pantry',
          checked: false
        })
      });
      if (rows && rows[0]) {
        items.unshift(rows[0]);
        render();
      }
    } catch (err) {
      alert('Could not add item: ' + err.message);
    }
  });

  root.querySelectorAll('[data-gtoggle]').forEach((chk) => {
    chk.addEventListener('change', async () => {
      const id = chk.dataset.gtoggle;
      const row = items.find((x) => String(x.id) === id);
      if (!row) return;
      row.checked = chk.checked;
      render();
      try {
        await api(`groceries?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ checked: row.checked })
        });
      } catch (err) {
        console.warn('Could not update grocery item:', err);
      }
    });
  });

  root.querySelectorAll('[data-gdel]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.gdel;
      const row = items.find((x) => String(x.id) === id);
      const label = row ? row.item : 'this item';
      const ok = await fhConfirmDelete(`Delete "${label}"?`, 'Delete?');
      if (!ok) return;
      await deleteByIds([id]);
    });
  });
}

export async function fetchGroceries() {
  try {
    const hid = getHouseholdId();
    items = (await api(`groceries?household_id=eq.${hid}&select=*&order=created_at.desc`)) || [];
    render();
  } catch (err) {
    console.warn('Could not load groceries:', err);
  }
}

export function initGroceriesModule() {
  window.renderGroceries = () => {};
  window.fhRefreshGroceries = fetchGroceries;
  const section = document.querySelector('section[data-tab="groceries"]');
  if (!section) return;

  injectStyles();

  section.innerHTML = `
    <div id="fhGroceriesModuleRoot"></div>
    <div id="groceryList" style="display:none"></div>
  `;

  render();
  fetchGroceries();
}

