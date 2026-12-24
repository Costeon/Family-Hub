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
    requestAnimationFrame(() => {
      const gridEl = root.querySelector('.fh-cal-grid.week-mode');
      const selEl = gridEl && gridEl.querySelector(`[data-cal-date="${selectedDate}"]`);
      if (gridEl && selEl && gridEl.scrollWidth > gridEl.clientWidth) {
        const target = selEl.offsetLeft - (gridEl.clientWidth - selEl.offsetWidth) / 2;
        gridEl.scrollTo({ left: Math.max(0, target), behavior: 'auto' });
      }
    });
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