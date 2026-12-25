import { HOUSE_PIN } from '../config.js';
import { api, createProfile, deleteProfile, getHouseholdId } from '../db.js';
import { state, setActiveProfile, getActiveProfile, subscribe } from '../state.js';
import { fhConfirmDelete } from './confirmModal.js';
import { isAdminPinRequired } from './settingsModal.js';
import { openProfileDrawer } from './profileDrawer.js';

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
    #fhProfileBtn {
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
      padding: 9px 10px;
      border-radius: 10px;
      font-weight: 600;
      font-size: 0.9rem;
      cursor: pointer;
      text-align: left;
    }
    .fh-pm-card.has-del { padding-right: 60px; }
    .fh-pm-card.active {
      border-color: var(--fh-accent, #3b82f6) !important;
      box-shadow: 0 0 0 2px var(--fh-accent-soft, rgba(59,130,246,0.2));
    }
    .fh-pm-actions {
      position: absolute;
      right: 4px;
      display: flex;
      align-items: center;
      gap: 2px;
    }
    .fh-pm-icon-btn {
      padding: 4px 5px !important;
      border: none !important;
      background: transparent !important;
      font-size: 0.85rem;
      opacity: 0.75;
      cursor: pointer;
    }
    .fh-pm-icon-btn:hover { opacity: 1; }
    .fh-pm-open-mine {
      width: 100%;
      margin-bottom: 12px;
      padding: 9px 12px;
      border-radius: 10px;
      font-weight: 600;
      font-size: 0.9rem;
      cursor: pointer;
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
  const dot = btn.querySelector('#fhProfileDot');
  const txt = btn.querySelector('.fh-pf-txt');
  if (active) {
    dot.style.background = active.color || '#3b82f6';
    txt.textContent = `${active.avatar_emoji || '\u{1F642}'} ${active.name}`;
  } else {
    dot.style.background = 'var(--fh-accent, #3b82f6)';
    txt.textContent = 'Shared';
  }
}

function closeModal() {
  const bd = document.getElementById('fhProfileBackdrop');
  if (bd) bd.classList.remove('open');
}

function renderModal() {
  const modal = document.getElementById('fhProfileModal');
  if (!modal) return;
  const activeId = state.activeProfileId;
  const activeProfile = getActiveProfile();

  const profileCards = [
    `<div class="fh-pm-card-wrap">
      <button type="button" class="fh-pm-card ${!activeId ? 'active' : ''}" data-pick-profile="">
        <span>&#127968;</span><span>Shared / Wall</span>
      </button>
    </div>`,
    ...state.profiles.map((p) => `
      <div class="fh-pm-card-wrap">
        <button type="button" class="fh-pm-card has-del ${activeId === p.id ? 'active' : ''}" data-pick-profile="${p.id}">
          <span>${p.avatar_emoji || '\u{1F642}'}</span>
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${p.name}</span>
        </button>
        <div class="fh-pm-actions">
          <button type="button" class="fh-pm-icon-btn" data-open-drawer="${p.id}" title="View ${p.name}'s profile & wish lists">&#127873;</button>
          <button type="button" class="fh-pm-icon-btn" data-del-profile="${p.id}" data-del-name="${p.name}" title="Delete ${p.name}">&#128465;&#65039;</button>
        </div>
      </div>
    `)
  ].join('');

  const openMineBtn = activeProfile
    ? `<button type="button" class="fh-pm-open-mine" id="fhOpenMyDrawerBtn">&#127873; Open ${activeProfile.name}'s Profile &amp; Wish Lists</button>`
    : '';

  modal.innerHTML = `
    <div class="fh-pm-head">
      <h3>Switch Profile</h3>
      <button type="button" id="fhProfileClose">Close</button>
    </div>

    ${openMineBtn}

    <div class="fh-pm-section">
      <div class="fh-pm-label">Who is using this device? (Tap &#127873; for Wish Lists)</div>
      <div class="fh-pm-grid">${profileCards}</div>
    </div>

    <div class="fh-pm-section" style="margin-bottom:0">
      <div class="fh-pm-label">Add a Person</div>
      <form class="fh-pm-form" id="fhAddProfileForm">
        <input type="text" class="fh-pm-input" id="fhNewProfileName" placeholder="Name (e.g., Dad, Mom, Ana)" required maxlength="24" />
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

  modal.querySelector('#fhOpenMyDrawerBtn')?.addEventListener('click', () => {
    if (!activeProfile) return;
    closeModal();
    openProfileDrawer(activeProfile.id);
  });

  modal.querySelectorAll('[data-pick-profile]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setActiveProfile(btn.dataset.pickProfile || null);
      renderModal();
    });
  });

  modal.querySelectorAll('[data-open-drawer]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.openDrawer;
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
        renderModal();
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
        setActiveProfile(created.id);
        renderModal();
      }
    } catch (err) {
      alert('Could not save profile: ' + err.message);
    }
  });
}

function ensureUI() {
  injectStyles();
  if (!document.getElementById('fhProfileBtn')) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'fhProfileBtn';
    btn.innerHTML = '<span id="fhProfileDot"></span><span class="fh-pf-txt">Shared</span>';
    btn.addEventListener('click', () => {
      renderModal();
      document.getElementById('fhProfileBackdrop').classList.add('open');
    });
    const pin = document.getElementById('pinBtn');
    if (pin && pin.parentNode) pin.parentNode.insertBefore(btn, pin);
    else (document.querySelector('header') || document.body).appendChild(btn);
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
}

export async function initProfileSwitcher() {
  ensureUI();
  subscribe(updateButton);
  updateButton();
  try {
    const hid = getHouseholdId();
    state.profiles = (await api(`profiles?household_id=eq.${hid}&select=*&order=created_at.asc`)) || [];
    updateButton();
  } catch (err) {
    console.warn('Could not load profiles:', err);
  }
}
