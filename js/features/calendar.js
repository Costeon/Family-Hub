import { api } from '../db.js';
import { fhConfirmDelete } from '../ui/confirmModal.js';

const PEOPLE = ['Mom', 'Dad', 'Joseph', 'Gino', 'Ana'];
const STATUSES = ['Planned', 'Shopped', 'Prepping', 'Ready'];
const HEADCOUNT_STATES = ['Home', 'Out', 'Running Late'];

const SYNC_MODE_KEY = 'fh_cal_sync_mode_v1'; // 'readonly' | 'twoway'

let dinners = {};
let statuses = {};
let calMode = 'week'; // 'week' | 'month'
let weekOffset = 0;
let monthOffset = 0;
let selectedDate = localToday();
let syncMode = loadSyncMode();
let inspectOpen = false;
let editorOpen = false;

function localToday() {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function isoDate(d) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function parseIsoDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function shiftIsoDate(iso, deltaDays) {
  const dt = parseIsoDate(iso);
  dt.setDate(dt.getDate() + deltaDays);
  return isoDate(dt);
}

function syncCalendarWindowToSelected() {
  const now = new Date();
  const sel = parseIsoDate(selectedDate);

  if (calMode === 'week') {
    const baseStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay() + weekOffset * 7);
    const baseEnd = new Date(baseStart);
    baseEnd.setDate(baseStart.getDate() + 6);
    if (sel < baseStart || sel > baseEnd) {
      const thisWeekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
      const selWeekStart = new Date(sel.getFullYear(), sel.getMonth(), sel.getDate() - sel.getDay());
      weekOffset = Math.round((selWeekStart - thisWeekStart) / (7 * 86400000));
    }
  } else {
    const monthDiff = (sel.getFullYear() - now.getFullYear()) * 12 + (sel.getMonth() - now.getMonth());
    monthOffset = monthDiff;
  }
}

function loadSyncMode() {
  try {
    return localStorage.getItem(SYNC_MODE_KEY) === 'twoway' ? 'twoway' : 'readonly';
  } catch {
    return 'readonly';
  }
}

function saveSyncMode(mode) {
  try {
    localStorage.setItem(SYNC_MODE_KEY, mode);
  } catch {}
}

function esc(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}

function formatReadableDate(iso) {
  try {
    const dt = parseIsoDate(iso);
    return dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  } catch {
    return iso;
  }
}

function getActivePerson() {
  const fromState = window.fhState?.activeProfile || window.state?.activeProfile || '';
  if (fromState) return String(fromState).trim();
  const chip = document.querySelector('[data-active-profile], .fh-profile-active, #activeProfileLabel');
  const txt = (chip?.dataset?.activeProfile || chip?.textContent || '').replace(/^.*?([^\s]+)$/, '$1').trim();
  return PEOPLE.includes(txt) ? txt : 'Dad';
}

function notifyHouseholdStatus(person, nextStatus, actor) {
  window.dispatchEvent(new CustomEvent('fh:status-changed', {
    detail: { person, status: nextStatus, updated_by: actor, updated_at: new Date().toISOString() }
  }));
  if (typeof window.fhPushStatusNotification === 'function') {
    window.fhPushStatusNotification({ person, status: nextStatus, updated_by: actor });
  }
}

function injectStyles() {
  if (document.getElementById('fhCalendarModuleStyles')) return;
  const style = document.createElement('style');
  style.id = 'fhCalendarModuleStyles';
  style.textContent = `
    .fh-cal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 10px;
    }
    .fh-cal-header h2 {
      margin: 0;
      font-size: 1.15rem;
    }
    .fh-cal-nav {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .fh-cal-nav button {
      padding: 5px 10px !important;
      border-radius: 8px !important;
      font-size: 0.82rem;
      font-weight: 700;
      cursor: pointer;
    }
    .fh-cal-sync-btn.is-twoway {
      background: var(--fh-accent) !important;
      color: var(--fh-accent-text) !important;
      border-color: var(--fh-accent) !important;
    }
    .fh-cal-dow {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 6px;
      margin-bottom: 6px;
      text-align: center;
      font-size: 0.76rem;
      font-weight: 700;
      color: var(--fh-muted);
    }
    .fh-cal-grid {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 6px;
    }
    @media (max-width: 640px) {
      .fh-cal-dow.week-mode { display: none; }
      .fh-cal-grid.week-mode {
        display: flex;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
        scroll-snap-type: x proximity;
        gap: 8px;
        padding-bottom: 8px;
      }
      .fh-cal-grid.week-mode > * {
        flex: 0 0 118px;
        scroll-snap-align: start;
      }
      .fh-cal-grid.month-mode {
        gap: 4px;
      }
    }
    .fh-cal-day {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      justify-content: space-between;
      gap: 4px;
      min-height: 76px;
      padding: 8px !important;
      border-radius: 12px !important;
      border: 1px solid var(--fh-border) !important;
      background: var(--fh-surface-alt) !important;
      color: var(--fh-text) !important;
      text-align: left;
      cursor: pointer;
      width: 100%;
    }
    .fh-cal-day.is-today {
      border-color: var(--fh-accent) !important;
    }
    .fh-cal-day.is-selected {
      background: var(--fh-accent-soft) !important;
      border-color: var(--fh-accent) !important;
      box-shadow: 0 0 0 2px var(--fh-accent);
    }
    .fh-cal-day.is-blank {
      opacity: 0.3;
      pointer-events: none;
    }
    .fh-cal-day-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      font-size: 0.82rem;
      font-weight: 700;
    }
    .fh-cal-badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 6px;
      border-radius: 999px;
      font-size: 0.74rem;
      font-weight: 700;
      background: var(--fh-surface);
      border: 1px solid var(--fh-accent);
      color: var(--fh-text);
      max-width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .fh-cal-cook {
      font-size: 0.76rem;
      font-weight: 600;
      color: var(--fh-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
    }
    .fh-cal-readonly-sheet {
      margin-top: 10px;
      padding: 12px;
      border-radius: 12px;
      border: 1px solid var(--fh-border);
      background: var(--fh-surface-alt);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .fh-cal-readonly-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .fh-cal-readonly-title {
      font-weight: 700;
      font-size: 0.92rem;
    }
    .fh-cal-readonly-meta {
      font-size: 0.84rem;
      color: var(--fh-muted);
    }

    /* Dinner Card */
    .fh-dinner-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 12px;
    }
    .fh-dinner-head-left {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .fh-dinner-head h2 {
      margin: 0;
      font-size: 1.15rem;
    }
    .fh-dinner-date-stepper {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .fh-dinner-date-stepper .fh-dinner-date {
      min-width: 0;
      padding: 0 2px;
    }
    .fh-dinner-step-btn {
      width: 28px;
      height: 28px;
      padding: 0 !important;
      border-radius: 8px !important;
      font-size: 0.82rem;
      font-weight: 700;
      cursor: pointer;
      flex-shrink: 0;
    }
    .fh-dinner-date {
      min-width: 96px;
      text-align: center;
      font-size: 0.84rem;
      font-weight: 600;
      color: var(--fh-muted);
    }
    .fh-dinner-trigger {
      padding: 5px 11px !important;
      border-radius: 10px !important;
      border: 1px solid var(--fh-border) !important;
      background: var(--fh-accent-soft) !important;
      color: var(--fh-accent) !important;
      font-size: 0.86rem;
      font-weight: 700;
      cursor: pointer;
      line-height: 1.1;
    }
    .fh-dinner-trigger.is-open {
      background: var(--fh-accent) !important;
      color: var(--fh-accent-text) !important;
      border-color: var(--fh-accent) !important;
    }
    .fh-dinner-summary {
      padding: 12px 14px;
      border-radius: 12px;
      border: 1px solid var(--fh-border);
      background: var(--fh-surface-alt);
      margin-bottom: 12px;
    }
    .fh-dinner-meal {
      font-size: 1.04rem;
      font-weight: 700;
      color: var(--fh-text);
    }
    .fh-dinner-cook-line {
      margin-top: 4px;
      font-size: 0.88rem;
      font-weight: 600;
      color: var(--fh-muted);
    }
    .fh-dinner-editor {
      padding: 12px;
      border-radius: 12px;
      border: 1px solid var(--fh-accent);
      background: var(--fh-surface);
      margin-bottom: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .fh-dinner-form {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .fh-dinner-form input {
      flex: 1;
      min-width: 160px;
    }
    .fh-dinner-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .fh-dinner-sub {
      font-size: 0.78rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--fh-muted);
      margin-bottom: 6px;
    }
    .fh-chip-row {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .fh-chip-btn {
      padding: 6px 12px !important;
      border-radius: 999px !important;
      font-size: 0.82rem;
      font-weight: 600;
      cursor: pointer;
      border: 1px solid var(--fh-border) !important;
      background: var(--fh-surface-alt) !important;
      color: var(--fh-text) !important;
    }
    .fh-chip-btn.is-home {
      background: var(--fh-accent) !important;
      border-color: var(--fh-accent) !important;
      color: var(--fh-accent-text) !important;
    }
    .fh-chip-btn.is-late {
      background: var(--fh-accent-soft) !important;
      border-color: var(--fh-accent) !important;
      color: var(--fh-text) !important;
    }
    .fh-chip-btn.is-locked,
.fh-chip-btn.is-home,
.fh-chip-btn.is-late {
  opacity: 1 !important;
  cursor: pointer !important;
  background: var(--fh-accent-soft) !important;
  border-color: var(--fh-border) !important;
  color: var(--fh-text) !important;
}
  `;
  document.head.appendChild(style);
}

function formatDinnerBadge(rec) {
  const cook = rec?.cook && rec.cook !== 'Open' ? rec.cook : '';
  if (!cook) return '';
  return `🍽️ ${esc(cook)}`;
}

function renderCalendar() {
  const root = document.getElementById('fhCalendarModuleRoot');
  if (!root) return;

  const now = new Date();
  const todayKey = localToday();
  let titleSuffix = '';
  let cellsHtml = '';

  if (calMode === 'week') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay() + weekOffset * 7);
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const key = isoDate(d);
      const rec = dinners[key] || {};
      const badge = formatDinnerBadge(rec);
      const label = d.toLocaleDateString(undefined, { weekday: 'short', month: 'numeric', day: 'numeric' });

      cellsHtml += `
        <button type="button" class="fh-cal-day ${key === selectedDate ? 'is-selected' : ''} ${key === todayKey ? 'is-today' : ''}" data-cal-date="${key}">
          <div class="fh-cal-day-top">
            <span>${label}</span>
          </div>
          ${badge ? `<span class="fh-cal-badge">${badge}</span>` : '<div class="fh-cal-cook">Open</div>'}
        </button>
      `;
    }
  } else {
    const first = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
    titleSuffix = ` • ${first.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}`;
    const startPad = first.getDay();
    const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();

    for (let p = 0; p < startPad; p++) {
      cellsHtml += `<div class="fh-cal-day is-blank"></div>`;
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(first.getFullYear(), first.getMonth(), day);
      const key = isoDate(d);
      const rec = dinners[key] || {};
      const badge = formatDinnerBadge(rec);

      cellsHtml += `
        <button type="button" class="fh-cal-day ${key === selectedDate ? 'is-selected' : ''} ${key === todayKey ? 'is-today' : ''}" data-cal-date="${key}">
          <div class="fh-cal-day-top">
            <span>${day}</span>
          </div>
          ${badge ? `<span class="fh-cal-badge">${badge}</span>` : '<div class="fh-cal-cook">Open</div>'}
        </button>
      `;
    }
  }

  const selRec = dinners[selectedDate] || {};
  const readOnlySheet = syncMode === 'readonly' && inspectOpen
    ? `
      <div class="fh-cal-readonly-sheet" role="region" aria-label="Synced entry details">
        <div class="fh-cal-readonly-top">
          <span class="fh-cal-readonly-title">${formatReadableDate(selectedDate)} — Read-Only View</span>
          <button type="button" id="fhCloseReadonlyBtn">Close</button>
        </div>
        <div class="fh-cal-readonly-meta">
          ${selRec.meal ? `🍽️ ${esc(selRec.meal)}` : 'No dinner planned'}
        </div>
      </div>
    `
    : '';

  root.innerHTML = `
    <div class="fh-cal-header">
      <h2>Calendar<span class="fh-dinner-date">${titleSuffix}</span></h2>
      <div class="fh-cal-nav">
        <button type="button" id="fhCalSyncMode" class="fh-cal-sync-btn ${syncMode === 'twoway' ? 'is-twoway' : ''}" title="Toggle Google Calendar sync behavior">
          ${syncMode === 'twoway' ? 'Sync: Two-Way' : 'Sync: Read-Only'}
        </button>
        <button type="button" id="fhCalPrev">&lt;</button>
        <button type="button" id="fhCalToday">Today</button>
        <button type="button" id="fhCalNext">&gt;</button>
        <button type="button" id="fhCalMode">${calMode === 'week' ? 'Month' : 'Week'}</button>
      </div>
    </div>
    <div class="fh-cal-dow ${calMode}-mode">
      <span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span>
    </div>
    <div class="fh-cal-grid ${calMode}-mode">${cellsHtml}</div>
    ${readOnlySheet}
  `;

  root.querySelector('#fhCalSyncMode').addEventListener('click', () => {
    syncMode = syncMode === 'twoway' ? 'readonly' : 'twoway';
    inspectOpen = false;
    saveSyncMode(syncMode);
    renderCalendar();
  });

  const closeRo = root.querySelector('#fhCloseReadonlyBtn');
  if (closeRo) {
    closeRo.addEventListener('click', () => {
      inspectOpen = false;
      renderCalendar();
    });
  }

  root.querySelector('#fhCalPrev').addEventListener('click', () => {
    if (calMode === 'week') weekOffset -= 1;
    else monthOffset -= 1;
    renderCalendar();
  });

  root.querySelector('#fhCalNext').addEventListener('click', () => {
    if (calMode === 'week') weekOffset += 1;
    else monthOffset += 1;
    renderCalendar();
  });

  root.querySelector('#fhCalToday').addEventListener('click', () => {
    weekOffset = 0;
    monthOffset = 0;
    selectedDate = localToday();
    renderAll();
  });

  root.querySelector('#fhCalMode').addEventListener('click', () => {
    calMode = calMode === 'week' ? 'month' : 'week';
    syncCalendarWindowToSelected();
    renderCalendar();
  });

  if (calMode === 'week') {
    const gridEl = root.querySelector('.fh-cal-grid.week-mode');
    const selEl = gridEl && gridEl.querySelector(`[data-cal-date="${selectedDate}"]`);
    if (gridEl && selEl && gridEl.scrollWidth > gridEl.clientWidth) {
      const gRect = gridEl.getBoundingClientRect();
      const sRect = selEl.getBoundingClientRect();
      gridEl.scrollLeft += (sRect.left - gRect.left) - (gridEl.clientWidth - sRect.width) / 2;
    }
  }
  root.querySelectorAll('[data-cal-date]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedDate = btn.dataset.calDate;
      if (syncMode === 'readonly') {
        inspectOpen = true;
        renderCalendar();
      } else {
        inspectOpen = false;
        editorOpen = true;
        renderAll();
      }
    });
  });
}

function stepSelectedDay(delta) {
  selectedDate = shiftIsoDate(selectedDate, delta);
  syncCalendarWindowToSelected();
  renderAll();
}

function renderDinner() {
  const root = document.getElementById('fhDinnerModuleRoot');
  if (!root) return;

  const rec = dinners[selectedDate] || {};
  const curCook = rec.cook && rec.cook !== 'Open' ? rec.cook : '';
  const curMeal = rec.meal || '';
  const curStatus = rec.status || 'Planned';
  const hasDinner = !!(curMeal || curCook);

  const editorHtml = editorOpen
    ? `
      <form class="fh-dinner-editor" id="fhDinnerForm">
        <div class="fh-dinner-form">
          <select id="fhCookSelect">
            <option value="">Unassigned</option>
            ${PEOPLE.map((p) => `<option value="${p}" ${curCook === p ? 'selected' : ''}>${p}</option>`).join('')}
          </select>
          <input id="fhMealInput" type="text" value="${esc(curMeal)}" placeholder="What's for dinner?" autocomplete="off" />
          <select id="fhStatusSelect">
            ${STATUSES.map((s) => `<option value="${s}" ${curStatus === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
        <div class="fh-dinner-actions">
          ${hasDinner ? `<button type="button" id="fhClearDinnerBtn">Clear</button>` : ''}
          <button type="button" id="fhCancelDinnerBtn">Cancel</button>
          <button type="submit" class="primary">Save</button>
        </div>
      </form>
    `
    : '';

  root.innerHTML = `
    <div class="fh-dinner-head">
      <div class="fh-dinner-head-left">
        <h2>Dinner</h2>
        <div class="fh-dinner-date-stepper">
          <button type="button" class="fh-dinner-step-btn" id="fhHeaderPrevDay" title="Previous day">&lt;</button>
          <span class="fh-dinner-date">${formatReadableDate(selectedDate)}</span>
          <button type="button" class="fh-dinner-step-btn" id="fhHeaderNextDay" title="Next day">&gt;</button>
        </div>
      </div>
      <button type="button" class="fh-dinner-trigger ${editorOpen ? 'is-open' : ''}" id="fhToggleDinnerEditor" title="${hasDinner ? 'Edit dinner' : 'Add dinner'}">
        ${editorOpen ? 'Close' : hasDinner ? '✏️' : '+'}
      </button>
    </div>

    <div class="fh-dinner-summary">
      <div class="fh-dinner-meal">${curMeal ? `🍽️ ${esc(curMeal)}` : 'No dinner planned yet'}</div>
      ${curCook ? `<div class="fh-dinner-cook-line">Cook: ${esc(curCook)}</div>` : ''}
    </div>

    ${editorHtml}

    <div class="fh-dinner-sub">Household Status</div>
    <div class="fh-chip-row">
      ${PEOPLE.map((p) => {
        const activePerson = getActivePerson();
        const canEdit = p === activePerson;
        const st = statuses[p] || 'Home';
        const cls = [
          st === 'Home' ? 'is-home' : st === 'Running Late' ? 'is-late' : '',
          canEdit ? '' : 'is-locked'
        ].filter(Boolean).join(' ');
        const tip = canEdit
          ? 'Tap to cycle Home / Out / Running Late'
          : `Only ${p} can change this status (switch profile to ${p})`;
        return `<button type="button" class="fh-chip-btn ${cls}" data-person="${p}" data-owner-locked="${!canEdit}" title="${esc(tip)}">${p}: ${esc(st)}</button>`;
      }).join('')}
    </div>
  `;

  root.querySelector('#fhHeaderPrevDay').addEventListener('click', () => stepSelectedDay(-1));
  root.querySelector('#fhHeaderNextDay').addEventListener('click', () => stepSelectedDay(1));

  root.querySelector('#fhToggleDinnerEditor').addEventListener('click', () => {
    editorOpen = !editorOpen;
    renderDinner();
    if (editorOpen) {
      const mealInput = document.getElementById('fhMealInput');
      if (mealInput) mealInput.focus();
    }
  });

  if (editorOpen) {
    root.querySelector('#fhCancelDinnerBtn').addEventListener('click', () => {
      editorOpen = false;
      renderDinner();
    });

    const clearBtn = root.querySelector('#fhClearDinnerBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', async () => {
        const ok = await fhConfirmDelete(`Clear dinner for ${formatReadableDate(selectedDate)}?`, 'Delete?');
        if (!ok) return;
        delete dinners[selectedDate];
        editorOpen = false;
        renderAll();
        try {
          await api(`dinners?date=eq.${encodeURIComponent(selectedDate)}`, { method: 'DELETE' });
        } catch (err) {
          console.warn('Could not clear dinner:', err);
        }
      });
    }

    root.querySelector('#fhDinnerForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        date: selectedDate,
        cook: root.querySelector('#fhCookSelect').value || 'Open',
        meal: root.querySelector('#fhMealInput').value.trim(),
        status: root.querySelector('#fhStatusSelect').value,
        updated_at: new Date().toISOString()
      };
      dinners[selectedDate] = payload;
      editorOpen = false;
      renderAll();
      try {
        await api('dinners?on_conflict=date', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify(payload)
        });
      } catch (err) {
        alert('Could not save dinner: ' + err.message);
      }
    });
  }

  root.querySelectorAll('[data-person]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const person = btn.dataset.person;
      const activePerson = getActivePerson();
      if (person !== activePerson) return;
      const cur = statuses[person] || 'Home';
      const idx = HEADCOUNT_STATES.indexOf(cur);
      const nextStatus = HEADCOUNT_STATES[(idx + 1) % HEADCOUNT_STATES.length];
      const stampedAt = new Date().toISOString();
      statuses[person] = nextStatus;
      renderDinner();
      notifyHouseholdStatus(person, nextStatus, activePerson);
      try {
        await api('household_status?on_conflict=person', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify({ person, status: nextStatus, updated_by: activePerson, updated_at: stampedAt })
        });
      } catch (err) {
        console.warn('Could not update status:', err);
      }
    });
  });
}

function renderAll() {
  renderCalendar();
  renderDinner();
}

async function fetchCalendarData() {
  try {
    const [dRows, sRows] = await Promise.all([
      api('dinners?select=*'),
      api('household_status?select=*')
    ]);
    dinners = Object.fromEntries((dRows || []).map((r) => [r.date, r]));
    statuses = Object.fromEntries((sRows || []).map((r) => [r.person, r.status]));
    renderAll();
  } catch (err) {
    console.warn('Could not load calendar data:', err);
  }
}

function ensureStatusToast() {
  let el = document.getElementById('fhStatusToast');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'fhStatusToast';
  el.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:10000;padding:10px 14px;border-radius:12px;background:var(--fh-surface);color:var(--fh-text);border:1px solid var(--fh-accent);box-shadow:0 8px 24px rgba(0,0,0,0.2);font-size:0.86rem;font-weight:700;display:none;';
  document.body.appendChild(el);
  return el;
}

window.addEventListener('fh:status-changed', (e) => {
  const { person, status, updated_by } = e.detail || {};
  if (!person || !status) return;
  const el = ensureStatusToast();
  el.textContent = `🔔 ${person} is now ${status} (by ${updated_by || person})`;
  el.style.display = 'block';
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.style.display = 'none'; }, 3600);
});

export function initCalendarModule() {
  window.renderCalendar = () => {};
  window.saveDinner = () => {};

  const calSection = document.querySelector('section[data-tab="calendar"]');
  const tonightSection = document.querySelector('section[data-tab="tonight"]');
  if (!calSection || !tonightSection) return;

  injectStyles();

  calSection.innerHTML = `<div id="fhCalendarModuleRoot"></div>`;
  tonightSection.innerHTML = `<div id="fhDinnerModuleRoot"></div>`;

  renderAll();
  fetchCalendarData();
}