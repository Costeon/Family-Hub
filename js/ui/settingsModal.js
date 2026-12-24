import { state, setTheme } from '../state.js';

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
      max-width: 390px;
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
  `;
  document.head.appendChild(style);
}

function renderModal() {
  const modal = document.getElementById('fhSettingsModal');
  if (!modal) return;

  const themeCards = THEMES.map((t) => `
    <button type="button" class="fh-st-card ${state.theme === t.id ? 'active' : ''}" data-pick-theme="${t.id}">
      ${t.label}
    </button>
  `).join('');

  modal.innerHTML = `
    <div class="fh-st-head">
      <h3>⚙️ Device Settings</h3>
      <button type="button" id="fhSettingsClose">Close</button>
    </div>

    <div class="fh-st-section">
      <div class="fh-st-label">Theme (This Device Only)</div>
      <div class="fh-st-grid">${themeCards}</div>
    </div>

    <div class="fh-st-section" style="margin-bottom:0">
      <div class="fh-st-label">Family Admin</div>
      <label class="fh-st-toggle">
        <span>Require Admin PIN to delete profiles</span>
        <input type="checkbox" id="fhAdminPinToggle" ${isAdminPinRequired() ? 'checked' : ''} />
      </label>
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

  modal.querySelector('#fhAdminPinToggle').addEventListener('change', (e) => {
    setAdminPinRequired(e.target.checked);
  });
}

export function initSettingsModal() {
  injectStyles();
  if (!document.getElementById('fhSettingsBtn')) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'fhSettingsBtn';
    btn.title = 'Device Settings & Theme';
    btn.textContent = '⚙️';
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
