import { HOUSE_PIN } from '../config.js';
import { api, createProfile, deleteProfile, getHouseholdId } from '../db.js';
import { state, setActiveProfile, getActiveProfile, subscribe } from '../state.js';
import { fhConfirmDelete } from './confirmModal.js';
import { isAdminPinRequired, openSettingsModal, DEVICE_MODE_KEY } from './settingsModal.js';
import { openProfileDrawer } from './profileDrawer.js';

const TABLET_IDLE_MS = 90000;

const EMOJIS = [
  '\u{1F642}', '\u{1F60E}', '\u{1F469}', '\u{1F468}', '\u{1F9D1}',
  '\u{1F467}', '\u{1F466}', '\u{1F43E}', '\u2B50', '\u{1F525}'
];

const COLORS = [
  { hex: '#3b82f6', label: 'Blue' },
  { hex: '#10b981', label: 'Green' },
  { hex: '#f59e0b', label: 'Amber' },
  { hex: '#ec4899', label: 'Pink' },
  { hex: '#8b5cf6', label: 'Purple' },
  { hex: '#ef4444', label: 'Red' }
];

let idleTimer = null;

function hasSavedDeviceMode() {
  try {
    const v = localStorage.getItem(DEVICE_MODE_KEY);
    return v === 'personal' || v === 'tablet';
  } catch {
    return false;
  }
}

export function getDeviceMode() {
  try {
    const saved = localStorage.getItem(DEVICE_MODE_KEY);
    if (saved === 'tablet' || saved === 'personal') return saved;
  } catch {}
  return 'personal';
}

function saveDeviceMode(mode, profileId) {
  const next = mode === 'tablet' ? 'tablet' : 'personal';
  try { localStorage.setItem(DEVICE_MODE_KEY, next); } catch {}
  if (next === 'tablet') {
    setActiveProfile(null);
    armTabletIdleReset();
  } else {
    if (profileId !== undefined) setActiveProfile(profileId || null);
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
  }
  updateButton();
}

function armTabletIdleReset() {
  if (idleTimer) clearTimeout(idleTimer);
  if (getDeviceMode() !== 'tablet') return;
  idleTimer = setTimeout(() => {
    if (getDeviceMode() === 'tablet' && state.activeProfileId) {
      setActiveProfile(null);
    }
  }, TABLET_IDLE_MS);
}

function verifyAdminPin() {
  if (!isAdminPinRequired()) return true;
  const entered = prompt('Enter 4-digit Family Admin PIN:');
  if (entered === HOUSE_PIN) return true;
  if (entered !== null) alert('Incorrect PIN.');
  return false;
}

function injectStyles() {
  if (document.getElementById('fhProfileStyles')) return;
  const style = document.createElement('style');
  style.id = 'fhProfileStyles';
  style.textContent = `
    #fhProfileBtn, #fhFamilyBtn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: 999px;
      font-size: 0.86rem;
      font-weight: 600;
      cursor: pointer;
    }
    #fhProfileDot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: var(--fh-accent, #3b82f6);
    }
    #fhProfileBackdrop {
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
    #fhProfileBackdrop.open { display: flex; }
    #fhProfileModal {
      width: 100%;
      max-width: 420px;
      max-height: 90vh;
      overflow-y: auto;
      background: var(--fh-surface, #ffffff);
      color: var(--fh-text, #111827);
      border: 1px solid var(--fh-border, #d1d5db);
      border-radius: 16px;
      padding: 18px;
      box-shadow: var(--fh-shadow, 0 12px 32px rgba(0,0,0,0.25));
    }
    .fh-pm-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 14px;
    }
    .fh-pm-head h3 { margin: 0; font-size: 1.1rem; }
    .fh-pm-section { margin-bottom: 16px; }
    .fh-pm-label {
      font-size: 0.78rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--fh-muted, #64748b);
      margin-bottom: 8px;
    }
    .fh-pm-hint {
      font-size: 0.82rem;
      color: var(--fh-muted, #64748b);
      margin-bottom: 10px;
      line-height: 1.4;
    }
    .fh-pm-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .fh-pm-card-wrap {
      position: relative;
      display: flex;
      align-items: center;
    }
    .fh-pm-card {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px;
      border-radius: 10px;
      font-weight: 600;
      font-size: 0.9rem;
      cursor: pointer;
      text-align: left;
    }
    .fh-pm-card.has-del { padding-right: 34px; }
    .fh-pm-card.active {
      border-color: var(--fh-accent, #3b82f6) !important;
      box-shadow: 0 0 0 2px var(--fh-accent-soft, rgba(59,130,246,0.2));
    }
    .fh-pm-actions {
      position: absolute;
      right: 4px;
      display: flex;
      align-items: center;
    }
    .fh-pm-icon-btn {
      padding: 4px 5px !important;
      border: none !important;
      background: transparent !important;
      font-size: 0.85rem;
      opacity: 0.7;
      cursor: pointer;
    }
    .fh-pm-icon-btn:hover { opacity: 1; }
    .fh-pm-action-btn {
      width: 100%;
      padding: 10px 12px;
      border-radius: 10px;
      font-weight: 600;
      font-size: 0.9rem;
      cursor: pointer;
      margin-bottom: 8px;
    }
    .fh-pm-form {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding-top: 10px;
      border-top: 1px solid var(--fh-border, #e2e8f0);
    }
    .fh-pm-row { display: flex; gap: 8px; }
    .fh-pm-input, .fh-pm-select { flex: 1; }
  `;
  document.head.appendChild(style);
}

function updateButton() {
  const btn = document.getElementById('fhProfileBtn');
  if (!btn) return;
  const active = getActiveProfile();
  const mode = getDeviceMode();
  const dot = btn.querySelector('#fhProfileDot');
  const txt = btn.querySelector('.fh-pf-txt');
  if (active) {
    dot.style.background = active.color || '#3b82f6';
    txt.textContent = `${active.avatar_emoji || '\u{1F642}'} ${active.name}`;
  } else {
    dot.style.background = 'var(--fh-accent, #3b82f6)';
    txt.textContent = mode === 'tablet' ? 'Shared Wall' : 'Set Profile';
  }
}

function closeModal() {
  const bd = document.getElementById('fhProfileBackdrop');
  if (bd) bd.classList.remove('open');
}

function openModal() {
  const bd = document.getElementById('fhProfileBackdrop');
  if (bd) bd.classList.add('open');
}

// 1. Family Directory Modal (peek-only: tapping any name opens their drawer, NEVER switches active device profile)
function renderFamilyModal() {
  const modal = document.getElementById('fhProfileModal');
  if (!modal) return;
  const activeId = state.activeProfileId;

  const cards = state.profiles.map((p) => `
    <div class="fh-pm-card-wrap">
      <button type="button" class="fh-pm-card has-del ${activeId === p.id ? 'active' : ''}" data-peek-profile="${p.id}">
        <span>${p.avatar_emoji || '\u{1F642}'}</span>
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${p.name}</span>
      </button>
      <div class="fh-pm-actions">
        <button type="button" class="fh-pm-icon-btn" data-del-profile="${p.id}" data-del-name="${p.name}" title="Delete ${p.name}">&#128465;&#65039;</button>
      </div>
    </div>
  `).join('');

  modal.innerHTML = `
    <div class="fh-pm-head">
      <h3>&#128106; Family Profiles</h3>
      <div style="display:flex;align-items:center;gap:6px">
        <button type="button" id="fhFamilySettingsBtn" title="Family Settings">&#9881;&#65039;</button>
        <button type="button" id="fhProfileClose">Close</button>
      </div>
    </div>

    <div class="fh-pm-hint">Tap anyone below to view their profile &amp; wish lists. Your device stays locked to your own profile.</div>

    <div class="fh-pm-section">
      <div class="fh-pm-grid">${cards || '<div class="fh-pm-hint">No profiles yet. Add one below!</div>'}</div>
    </div>

    <div class="fh-pm-section" style="margin-bottom:0">
      <div class="fh-pm-label">Add a Family Member</div>
      <form class="fh-pm-form" id="fhAddProfileForm">
        <input type="text" class="fh-pm-input" id="fhNewProfileName" placeholder="Name (e.g., Dad, Mom, Joseph)" required maxlength="24" />
        <div class="fh-pm-row">
          <select class="fh-pm-select" id="fhNewProfileEmoji">
            ${EMOJIS.map((e) => `<option value="${e}">${e}</option>`).join('')}
          </select>
          <select class="fh-pm-select" id="fhNewProfileColor">
            ${COLORS.map((c) => `<option value="${c.hex}">${c.label}</option>`).join('')}
          </select>
          <button type="submit" class="primary">Add</button>
        </div>
      </form>
    </div>
  `;

  modal.querySelector('#fhProfileClose').addEventListener('click', closeModal);
  modal.querySelector('#fhFamilySettingsBtn')?.addEventListener('click', () => {
    closeModal();
    openSettingsModal('family');
  });

  modal.querySelectorAll('[data-peek-profile]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.peekProfile;
      closeModal();
      openProfileDrawer(id);
    });
  });

  modal.querySelectorAll('[data-del-profile]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!verifyAdminPin()) return;
      const id = btn.dataset.delProfile;
      const name = btn.dataset.delName || 'this profile';
      const ok = await fhConfirmDelete(`Delete "${name}" from your household profiles?`, 'Delete?');
      if (!ok) return;
      try {
        await deleteProfile(id);
        state.profiles = state.profiles.filter((p) => p.id !== id);
        if (state.activeProfileId === id) setActiveProfile(null);
        renderFamilyModal();
      } catch (err) {
        alert('Could not delete profile: ' + err.message);
      }
    });
  });

  modal.querySelector('#fhAddProfileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nameInput = modal.querySelector('#fhNewProfileName');
    const name = nameInput.value.trim();
    if (!name) return;
    const avatar_emoji = modal.querySelector('#fhNewProfileEmoji').value;
    const color = modal.querySelector('#fhNewProfileColor').value;
    try {
      const created = await createProfile({ name, avatar_emoji, color });
      if (created) {
        state.profiles.push(created);
        renderFamilyModal();
      }
    } catch (err) {
      alert('Could not save profile: ' + err.message);
    }
  });

  openModal();
}

// 2. Shared Wall Modal (for tablets or personal devices that haven't picked an owner yet)
function renderSharedWallModal() {
  const modal = document.getElementById('fhProfileModal');
  if (!modal) return;
  const activeId = state.activeProfileId;
  const mode = getDeviceMode();

  const cards = [
    `<button type="button" class="fh-pm-card ${!activeId ? 'active' : ''}" data-pick-temp="">
      <span>&#127968;</span><span>Shared Wall</span>
    </button>`,
    ...state.profiles.map((p) => `
      <button type="button" class="fh-pm-card ${activeId === p.id ? 'active' : ''}" data-pick-temp="${p.id}">
        <span>${p.avatar_emoji || '\u{1F642}'}</span>
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${p.name}</span>
      </button>
    `)
  ].join('');

  modal.innerHTML = `
    <div class="fh-pm-head">
      <h3>${mode === 'tablet' ? '&#127968; Shared Wall' : 'Set Your Profile'}</h3>
      <button type="button" id="fhProfileClose">Close</button>
    </div>

    <div class="fh-pm-hint">${
      mode === 'tablet'
        ? 'Temporarily act as someone on this tablet (resets back to Shared after 90s idle), or open Settings.'
        : 'Pick your profile below to lock this personal device to you.'
    }</div>

    <div class="fh-pm-section">
      <div class="fh-pm-grid">${cards}</div>
    </div>

    <button type="button" class="fh-pm-action-btn" id="fhWallOpenSettingsBtn">&#9881;&#65039; Open Settings &amp; Alerts</button>
  `;

  modal.querySelector('#fhProfileClose').addEventListener('click', closeModal);

  modal.querySelectorAll('[data-pick-temp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setActiveProfile(btn.dataset.pickTemp || null);
      armTabletIdleReset();
      closeModal();
    });
  });

  modal.querySelector('#fhWallOpenSettingsBtn').addEventListener('click', () => {
    closeModal();
    openSettingsModal();
  });

  openModal();
}

// 3. First-Time Device Setup Prompt (runs once on a device with no saved mode)
function renderFirstRunSetupModal() {
  const modal = document.getElementById('fhProfileModal');
  if (!modal) return;

  const profileOptions = [
    '<option value="">-- Choose your profile --</option>',
    ...state.profiles.map(
      (p) => `<option value="${p.id}" ${state.activeProfileId === p.id ? 'selected' : ''}>${p.avatar_emoji || '\u{1F642}'} ${p.name}</option>`
    )
  ].join('');

  modal.innerHTML = `
    <div class="fh-pm-head">
      <h3>Welcome to Family Hub</h3>
      <button type="button" id="fhSetupSkip">Later</button>
    </div>

    <div class="fh-pm-hint">How is this device used? You can always change this later in Settings.</div>

    <div class="fh-pm-section">
      <div class="fh-pm-label">Option 1: Personal Device (Phone / Laptop)</div>
      <div class="fh-pm-row" style="margin-bottom:8px">
        <select class="fh-pm-select" id="fhSetupProfileSelect">${profileOptions}</select>
        <button type="button" class="primary" id="fhSetupPersonalBtn">Lock to Me</button>
      </div>
    </div>

    <div class="fh-pm-section" style="margin-bottom:0">
      <div class="fh-pm-label">Option 2: Shared Wall Tablet</div>
      <button type="button" class="fh-pm-action-btn" id="fhSetupTabletBtn">&#127968; Use as Shared Wall Tablet</button>
    </div>
  `;

  modal.querySelector('#fhSetupSkip').addEventListener('click', closeModal);

  modal.querySelector('#fhSetupPersonalBtn').addEventListener('click', () => {
    const picked = modal.querySelector('#fhSetupProfileSelect').value;
    if (!picked) {
      alert('Please choose your profile first.');
      return;
    }
    saveDeviceMode('personal', picked);
    closeModal();
  });

  modal.querySelector('#fhSetupTabletBtn').addEventListener('click', () => {
    saveDeviceMode('tablet', null);
    closeModal();
  });

  openModal();
}

function ensureUI() {
  injectStyles();
  const pin = document.getElementById('pinBtn');
  const host = (pin && pin.parentNode) ? pin.parentNode : (document.querySelector('header') || document.body);

  if (!document.getElementById('fhProfileBtn')) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'fhProfileBtn';
    btn.innerHTML = '<span id="fhProfileDot"></span><span class="fh-pf-txt">Shared</span>';
    btn.addEventListener('click', () => {
      const mode = getDeviceMode();
      const active = getActiveProfile();
      if (mode === 'personal' && active) {
        openProfileDrawer(active.id);
      } else {
        renderSharedWallModal();
      }
    });
    if (pin && pin.parentNode) pin.parentNode.insertBefore(btn, pin);
    else host.appendChild(btn);
  }

  if (!document.getElementById('fhFamilyBtn')) {
    const fBtn = document.createElement('button');
    fBtn.type = 'button';
    fBtn.id = 'fhFamilyBtn';
    fBtn.innerHTML = '<span>&#128106;</span><span>Family</span>';
    fBtn.addEventListener('click', renderFamilyModal);
    if (pin && pin.parentNode) pin.parentNode.insertBefore(fBtn, pin);
    else host.appendChild(fBtn);
  }

  if (!document.getElementById('fhProfileBackdrop')) {
    const bd = document.createElement('div');
    bd.id = 'fhProfileBackdrop';
    bd.innerHTML = '<div id="fhProfileModal" role="dialog" aria-modal="true"></div>';
    bd.addEventListener('click', (e) => {
      if (e.target === bd) closeModal();
    });
    document.body.appendChild(bd);
  }

  ['pointerdown', 'keydown', 'scroll'].forEach((ev) => {
    window.addEventListener(ev, () => armTabletIdleReset(), { passive: true });
  });

  window.addEventListener('fh-device-mode-changed', () => {
    updateButton();
    armTabletIdleReset();
  });
}

export async function initProfileSwitcher() {
  ensureUI();
  subscribe(() => {
    updateButton();
    armTabletIdleReset();
  });
  if (getDeviceMode() === 'tablet' && state.activeProfileId) {
    setActiveProfile(null);
  }
  updateButton();
  try {
    const hid = getHouseholdId();
    state.profiles = (await api(`profiles?household_id=eq.${hid}&select=*&order=created_at.asc`)) || [];
    updateButton();
    if (!hasSavedDeviceMode() && state.profiles.length > 0) {
      renderFirstRunSetupModal();
    }
  } catch (err) {
    console.warn('Could not load profiles:', err);
  }
}
