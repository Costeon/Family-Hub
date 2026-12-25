import { state, setTheme } from '../state.js';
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

function injectStyles() {
  if (document.getElementById('fhSettingsStyles')) return;
  const style = document.createElement('style');
  style.id = 'fhSettingsStyles';
  style.textContent = `
    #fhSettingsBtn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 6px 10px;
      border-radius: 999px;
      font-size: 0.95rem;
      cursor: pointer;
    }
    #fhSettingsBackdrop {
      position: fixed;
      inset: 0;
      z-index: 9998;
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
      max-width: 410px;
      max-height: 85vh;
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
    .fh-st-row input {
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

function renderModal() {
  const modal = document.getElementById('fhSettingsModal');
  if (!modal) return;

  const activeId = state.activeProfileId || null;
  const wishAlertsOn = getWishListAlertsEnabled(activeId);
  const reactAlertsOn = getNoticeReactionAlertsEnabled(activeId);

  const themeCards = THEMES.map((t) => `
    <button type="button" class="fh-st-card ${state.theme === t.id ? 'active' : ''}" data-pick-theme="${t.id}">
      ${t.label}
    </button>
  `).join('');

  modal.innerHTML = `
    <div class="fh-st-head">
      <h3>&#9881;&#65039; Device Settings</h3>
      <button type="button" id="fhSettingsClose">Close</button>
    </div>

    <div class="fh-st-section">
      <div class="fh-st-label">Theme (This Device Only)</div>
      <div class="fh-st-grid">${themeCards}</div>
    </div>

    <div class="fh-st-section">
      <div class="fh-st-label">Alerts (This Device)</div>
      <div class="fh-st-stack">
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
  `;

  modal.querySelector('#fhSettingsClose').addEventListener('click', () => {
    document.getElementById('fhSettingsBackdrop').classList.remove('open');
  });

  modal.querySelectorAll('[data-pick-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setTheme(btn.dataset.pickTheme);
      renderModal();
    });
  });

  modal.querySelector('#fhWishListAlertToggle').addEventListener('change', (e) => {
    setWishListAlertsEnabled(state.activeProfileId || null, e.target.checked);
    if (typeof window.fhSyncPushPrefs === 'function') window.fhSyncPushPrefs({ wishlists: e.target.checked });
  });

  modal.querySelector('#fhNoticeReactAlertToggle').addEventListener('change', (e) => {
    setNoticeReactionAlertsEnabled(state.activeProfileId || null, e.target.checked);
    if (typeof window.fhSyncPushPrefs === 'function') window.fhSyncPushPrefs({ reactions: e.target.checked });
  });

  modal.querySelector('#fhAdminPinToggle').addEventListener('change', (e) => {
    setAdminPinRequired(e.target.checked);
  });

  modal.querySelector('#fhPoopFlagToggle').addEventListener('change', async (e) => {
    const msgEl = modal.querySelector('#fhHhMsg');
    if (msgEl) msgEl.textContent = 'Saving household setting...';
    try {
      await updateHouseholdSettings({ allowPoopReaction: e.target.checked });
      if (msgEl) msgEl.textContent = 'Household setting saved.';
    } catch {
      if (msgEl) msgEl.textContent = 'Could not save household setting.';
    }
  });

  modal.querySelector('#fhCopyCodeBtn').addEventListener('click', async () => {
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

  modal.querySelector('#fhJoinHhBtn').addEventListener('click', async () => {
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

  modal.querySelector('#fhCreateHhBtn').addEventListener('click', async () => {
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

  hydrateHouseholdSection(modal);
}

export function initSettingsModal() {
  injectStyles();
  if (!document.getElementById('fhSettingsBtn')) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'fhSettingsBtn';
    btn.title = 'Device Settings & Theme';
    btn.textContent = '\u2699\uFE0F';
    btn.addEventListener('click', () => {
      renderModal();
      document.getElementById('fhSettingsBackdrop').classList.add('open');
    });
    const pin = document.getElementById('pinBtn');
    if (pin && pin.parentNode) pin.parentNode.insertBefore(btn, pin);
    else (document.querySelector('header') || document.body).appendChild(btn);
  }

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
