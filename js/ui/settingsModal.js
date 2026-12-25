import { state, setTheme, setActiveProfile } from '../state.js';
import {
  fetchCurrentHousehold,
  createHousehold,
  joinHouseholdByCode,
  getHouseholdFlag,
  updateHouseholdSettings
} from '../features/household.js';
import {
  getNoticeReactionAlertsEnabled,
  setNoticeReactionAlertsEnabled,
  getWishListAlertsEnabled,
  setWishListAlertsEnabled
} from '../pushNotifications.js';

export const PIN_PREF_KEY = 'fh_require_admin_pin_v1';
export const DEVICE_MODE_KEY = 'fh_device_mode_v1';

const THEMES = [
  { id: 'parchment', label: 'Parchment' },
  { id: 'dark', label: 'Dark' },
  { id: 'shop-light', label: 'Shop Light' },
  { id: 'sage', label: 'Sage' }
];

export function isAdminPinRequired() {
  try {
    return localStorage.getItem(PIN_PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

function setAdminPinRequired(val) {
  try {
    localStorage.setItem(PIN_PREF_KEY, val ? 'true' : 'false');
  } catch {}
}

function getSavedDeviceMode() {
  try {
    const v = localStorage.getItem(DEVICE_MODE_KEY);
    if (v === 'personal' || v === 'tablet') return v;
  } catch {}
  return 'personal';
}

function saveDeviceMode(mode) {
  const next = mode === 'tablet' ? 'tablet' : 'personal';
  try { localStorage.setItem(DEVICE_MODE_KEY, next); } catch {}
  if (next === 'tablet') {
    setActiveProfile(null);
  }
  window.dispatchEvent(new CustomEvent('fh-device-mode-changed', { detail: { mode: next } }));
}

function injectStyles() {
  if (document.getElementById('fhSettingsStyles')) return;
  const style = document.createElement('style');
  style.id = 'fhSettingsStyles';
  style.textContent = `
    #fhSettingsBackdrop {
      position: fixed;
      inset: 0;
      z-index: 10020;
      display: none;
      align-items: center;
      justify-content: center;
      padding: 16px;
      background: rgba(15, 23, 42, 0.58);
      backdrop-filter: blur(3px);
    }
    #fhSettingsBackdrop.open { display: flex; }
    #fhSettingsModal {
      width: 100%;
      max-width: 420px;
      max-height: 88vh;
      overflow-y: auto;
      background: var(--fh-surface, #ffffff);
      color: var(--fh-text, #111827);
      border: 1px solid var(--fh-border, #d1d5db);
      border-radius: 16px;
      padding: 18px;
      box-shadow: var(--fh-shadow, 0 12px 32px rgba(0,0,0,0.25));
    }
    .fh-st-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 14px;
    }
    .fh-st-head h3 { margin: 0; font-size: 1.1rem; }
    .fh-st-section { margin-bottom: 16px; }
    .fh-st-label {
      font-size: 0.78rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--fh-muted, #64748b);
      margin-bottom: 8px;
    }
    .fh-st-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .fh-st-card {
      padding: 10px 12px;
      border-radius: 10px;
      font-weight: 600;
      font-size: 0.9rem;
      cursor: pointer;
      text-align: left;
    }
    .fh-st-card.active {
      border-color: var(--fh-accent, #3b82f6) !important;
      box-shadow: 0 0 0 2px var(--fh-accent-soft, rgba(59,130,246,0.2));
    }
    .fh-st-hint {
      font-size: 0.8rem;
      color: var(--fh-muted, #64748b);
      margin-top: 6px;
    }
    .fh-st-stack {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .fh-st-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--fh-border, #cbd5e1);
      background: var(--fh-surface-alt, #f8fafc);
      font-size: 0.88rem;
      font-weight: 600;
      cursor: pointer;
    }
    .fh-st-box {
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--fh-border, #cbd5e1);
      background: var(--fh-surface-alt, #f8fafc);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .fh-st-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .fh-st-row input, .fh-st-row select {
      flex: 1;
      min-width: 0;
      padding: 7px 10px;
      border-radius: 8px;
      border: 1px solid var(--fh-border, #cbd5e1);
      font-size: 0.88rem;
    }
    .fh-st-code {
      font-family: monospace;
      font-weight: 700;
      font-size: 0.95rem;
      letter-spacing: 0.05em;
    }
    .fh-st-msg {
      font-size: 0.82rem;
      color: var(--fh-muted, #64748b);
      min-height: 16px;
    }
  `;
  document.head.appendChild(style);
}

async function hydrateHouseholdSection(modal) {
  const nameEl = modal.querySelector('#fhHhName');
  const codeEl = modal.querySelector('#fhHhCode');
  const poopToggle = modal.querySelector('#fhPoopFlagToggle');
  const msgEl = modal.querySelector('#fhHhMsg');

  try {
    const hh = await fetchCurrentHousehold();
    if (hh) {
      if (nameEl) nameEl.textContent = hh.name || 'My Family';
      if (codeEl) codeEl.textContent = hh.invite_code || '\u2014';
      if (poopToggle) poopToggle.checked = getHouseholdFlag(hh, 'allowPoopReaction', true);
    } else if (nameEl) {
      nameEl.textContent = 'Default Household';
    }
  } catch {
    if (msgEl) msgEl.textContent = 'Could not load household details.';
  }
}

let currentScope = 'all';

function renderModal() {
  const modal = document.getElementById('fhSettingsModal');
  if (!modal) return;

  const activeId = state.activeProfileId || '';
  const mode = getSavedDeviceMode();
  const wishAlertsOn = getWishListAlertsEnabled(activeId || null);
  const reactAlertsOn = getNoticeReactionAlertsEnabled(activeId || null);

  const profileOptions = [
    '<option value="">-- Choose your profile --</option>',
    ...(state.profiles || []).map(
      (p) => `<option value="${p.id}" ${activeId === p.id ? 'selected' : ''}>${p.avatar_emoji || '\u{1F642}'} ${p.name}</option>`
    )
  ].join('');

  const themeCards = THEMES.map((t) => `
    <button type="button" class="fh-st-card ${state.theme === t.id ? 'active' : ''}" data-pick-theme="${t.id}">
      ${t.label}
    </button>
  `).join('');

  const showPersonal = currentScope === 'all' || currentScope === 'personal';
  const showFamily = currentScope === 'all' || currentScope === 'family';
  const headingText = currentScope === 'personal'
    ? '&#9881;&#65039; Personal &amp; Device Settings'
    : currentScope === 'family'
      ? '&#9881;&#65039; Family Settings'
      : '&#9881;&#65039; Settings';

  const personalHtml = showPersonal ? `
    <div class="fh-st-section">
      <div class="fh-st-label">This Device Setup</div>
      <div class="fh-st-grid">
        <button type="button" class="fh-st-card ${mode === 'personal' ? 'active' : ''}" data-st-mode="personal">Personal Device</button>
        <button type="button" class="fh-st-card ${mode === 'tablet' ? 'active' : ''}" data-st-mode="tablet">Shared Wall Tablet</button>
      </div>
      ${mode === 'personal' ? `
        <div class="fh-st-box" style="margin-top:8px">
          <div style="font-size:0.82rem;font-weight:600">Lock this device to:</div>
          <div class="fh-st-row">
            <select id="fhDeviceOwnerSelect">${profileOptions}</select>
          </div>
          <div class="fh-st-hint" style="margin-top:0">Your top bar stays locked to you. Use the Family button to peek at other profiles.</div>
        </div>
      ` : `
        <div class="fh-st-hint">Defaults to Shared Wall and resets back after 90 seconds of inactivity.</div>
      `}
    </div>

    <div class="fh-st-section">
      <div class="fh-st-label">Alerts (This Device)</div>
      <div class="fh-st-stack">
        <button type="button" class="fh-st-card" id="fhOpenPushAlertsBtn" style="width:100%;display:flex;align-items:center;justify-content:space-between">
          <span>&#128276; Push Notifications &amp; Test Alert</span>
          <span>&#8250;</span>
        </button>
        <label class="fh-st-toggle">
          <span>Notify when someone starts a new wish list</span>
          <input type="checkbox" id="fhWishListAlertToggle" ${wishAlertsOn ? 'checked' : ''} />
        </label>
        <label class="fh-st-toggle">
          <span>Notify on notice reactions</span>
          <input type="checkbox" id="fhNoticeReactAlertToggle" ${reactAlertsOn ? 'checked' : ''} />
        </label>
      </div>
    </div>

    <div class="fh-st-section" ${!showFamily ? 'style="margin-bottom:0"' : ''}>
      <div class="fh-st-label">Theme (This Device Only)</div>
      <div class="fh-st-grid">${themeCards}</div>
    </div>
  ` : '';

  const familyHtml = showFamily ? `
    <div class="fh-st-section">
      <div class="fh-st-label">Family Admin</div>
      <label class="fh-st-toggle">
        <span>Require Admin PIN to delete profiles</span>
        <input type="checkbox" id="fhAdminPinToggle" ${isAdminPinRequired() ? 'checked' : ''} />
      </label>
    </div>

    <div class="fh-st-section">
      <div class="fh-st-label">Household Feature Flags (All Devices)</div>
      <label class="fh-st-toggle">
        <span>Allow &#128169; reaction on notices</span>
        <input type="checkbox" id="fhPoopFlagToggle" checked />
      </label>
    </div>

    <div class="fh-st-section" style="margin-bottom:0">
      <div class="fh-st-label">Household &amp; Invite Code</div>
      <div class="fh-st-box">
        <div class="fh-st-row" style="justify-content:space-between">
          <div>
            <div id="fhHhName" style="font-weight:700;font-size:0.95rem">Loading...</div>
            <div style="font-size:0.8rem;color:var(--fh-muted,#64748b)">Code: <span id="fhHhCode" class="fh-st-code">...</span></div>
          </div>
          <button type="button" id="fhCopyCodeBtn">Copy</button>
        </div>

        <div class="fh-st-row">
          <input type="text" id="fhJoinCodeInput" placeholder="Enter invite code (e.g. FAM-XXXXXX)" />
          <button type="button" id="fhJoinHhBtn">Join</button>
        </div>

        <div class="fh-st-row">
          <input type="text" id="fhNewHhNameInput" placeholder="New household name" />
          <button type="button" id="fhCreateHhBtn">Create</button>
        </div>

        <div id="fhHhMsg" class="fh-st-msg"></div>
      </div>
    </div>
  ` : '';

  modal.innerHTML = `
    <div class="fh-st-head">
      <h3>${headingText}</h3>
      <button type="button" id="fhSettingsClose">Close</button>
    </div>
    ${personalHtml}
    ${familyHtml}
  `;

  modal.querySelector('#fhSettingsClose')?.addEventListener('click', () => {
    document.getElementById('fhSettingsBackdrop').classList.remove('open');
  });

  modal.querySelectorAll('[data-st-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      saveDeviceMode(btn.dataset.stMode);
      renderModal();
    });
  });

  modal.querySelector('#fhDeviceOwnerSelect')?.addEventListener('change', (e) => {
    setActiveProfile(e.target.value || null);
    window.dispatchEvent(new CustomEvent('fh-device-mode-changed', { detail: { mode: 'personal' } }));
  });

  modal.querySelector('#fhOpenPushAlertsBtn')?.addEventListener('click', () => {
    document.getElementById('fhSettingsBackdrop').classList.remove('open');
    if (typeof window.fhOpenPushAlertsModal === 'function') {
      window.fhOpenPushAlertsModal();
    } else {
      alert('Push alerts are still loading \u2014 please try again in a moment.');
    }
  });

  modal.querySelectorAll('[data-pick-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setTheme(btn.dataset.pickTheme);
      renderModal();
    });
  });

  modal.querySelector('#fhWishListAlertToggle')?.addEventListener('change', (e) => {
    setWishListAlertsEnabled(state.activeProfileId || null, e.target.checked);
    if (typeof window.fhSyncPushPrefs === 'function') window.fhSyncPushPrefs({ wishlists: e.target.checked });
  });

  modal.querySelector('#fhNoticeReactAlertToggle')?.addEventListener('change', (e) => {
    setNoticeReactionAlertsEnabled(state.activeProfileId || null, e.target.checked);
    if (typeof window.fhSyncPushPrefs === 'function') window.fhSyncPushPrefs({ reactions: e.target.checked });
  });

  modal.querySelector('#fhAdminPinToggle')?.addEventListener('change', (e) => {
    setAdminPinRequired(e.target.checked);
  });

  modal.querySelector('#fhPoopFlagToggle')?.addEventListener('change', async (e) => {
    const msgEl = modal.querySelector('#fhHhMsg');
    if (msgEl) msgEl.textContent = 'Saving household setting...';
    try {
      await updateHouseholdSettings({ allowPoopReaction: e.target.checked });
      if (msgEl) msgEl.textContent = 'Household setting saved.';
    } catch {
      if (msgEl) msgEl.textContent = 'Could not save household setting.';
    }
  });

  modal.querySelector('#fhCopyCodeBtn')?.addEventListener('click', async () => {
    const code = modal.querySelector('#fhHhCode')?.textContent?.trim();
    const msgEl = modal.querySelector('#fhHhMsg');
    if (!code || code === '...') return;
    try {
      await navigator.clipboard.writeText(code);
      if (msgEl) msgEl.textContent = 'Invite code copied!';
    } catch {
      if (msgEl) msgEl.textContent = `Invite code: ${code}`;
    }
  });

  modal.querySelector('#fhJoinHhBtn')?.addEventListener('click', async () => {
    const input = modal.querySelector('#fhJoinCodeInput');
    const msgEl = modal.querySelector('#fhHhMsg');
    const code = input?.value?.trim();
    if (!code) {
      if (msgEl) msgEl.textContent = 'Enter an invite code first.';
      return;
    }
    if (msgEl) msgEl.textContent = 'Joining household...';
    try {
      const found = await joinHouseholdByCode(code);
      if (!found) {
        if (msgEl) msgEl.textContent = 'No household found with that code.';
        return;
      }
      if (msgEl) msgEl.textContent = `Joined ${found.name}! Reloading...`;
      setTimeout(() => location.reload(), 600);
    } catch {
      if (msgEl) msgEl.textContent = 'Could not join household.';
    }
  });

  modal.querySelector('#fhCreateHhBtn')?.addEventListener('click', async () => {
    const input = modal.querySelector('#fhNewHhNameInput');
    const msgEl = modal.querySelector('#fhHhMsg');
    const name = input?.value?.trim();
    if (!name) {
      if (msgEl) msgEl.textContent = 'Enter a name for the new household.';
      return;
    }
    if (msgEl) msgEl.textContent = 'Creating household...';
    try {
      const created = await createHousehold(name, state.activeProfileId || null);
      if (!created) {
        if (msgEl) msgEl.textContent = 'Could not create household.';
        return;
      }
      if (msgEl) msgEl.textContent = `Created ${created.name} (${created.invite_code})! Reloading...`;
      setTimeout(() => location.reload(), 800);
    } catch {
      if (msgEl) msgEl.textContent = 'Could not create household.';
    }
  });

  if (showFamily) hydrateHouseholdSection(modal);
}

export function openSettingsModal(scope = 'all') {
  currentScope = scope || 'all';
  initSettingsModal();
  renderModal();
  const bd = document.getElementById('fhSettingsBackdrop');
  if (bd) bd.classList.add('open');
}

export function initSettingsModal() {
  injectStyles();
  if (!document.getElementById('fhSettingsBackdrop')) {
    const bd = document.createElement('div');
    bd.id = 'fhSettingsBackdrop';
    bd.innerHTML = '<div id="fhSettingsModal" role="dialog" aria-modal="true"></div>';
    bd.addEventListener('click', (e) => {
      if (e.target === bd) bd.classList.remove('open');
    });
    document.body.appendChild(bd);
  }
}
