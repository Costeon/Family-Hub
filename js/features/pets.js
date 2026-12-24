import { api } from '../db.js';
import { fhConfirmDelete } from '../ui/confirmModal.js';

const SLOTS = [
  { key: 'morning', label: 'Morning' },
  { key: 'afternoon', label: 'Afternoon' },
  { key: 'evening', label: 'Evening' }
];

const PEOPLE = [
  { name: 'Mom', initials: 'M' },
  { name: 'Dad', initials: 'D' },
  { name: 'Joseph', initials: 'J' },
  { name: 'Gino', initials: 'G' },
  { name: 'Ana', initials: 'A' }
];

let petFeedings = {};
let pendingSlot = null;

function localToday() {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function formatTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

function injectStyles() {
  if (document.getElementById('fhPetsModuleStyles')) return;
  const style = document.createElement('style');
  style.id = 'fhPetsModuleStyles';
  style.textContent = `
    #fhPetCenterCard .fh-pet-subhead {
      font-size: 0.84rem;
      font-weight: 700;
      color: var(--fh-muted);
      margin-bottom: 8px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .fh-pet-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .fh-pet-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 11px 13px;
      border-radius: 12px;
      border: 1px solid var(--fh-border);
      background: var(--fh-surface-alt);
      color: var(--fh-text);
      cursor: pointer;
      transition: border-color 0.15s ease, background 0.15s ease;
    }
    .fh-pet-row.is-fed {
      border-color: var(--fh-accent);
      background: var(--fh-accent-soft);
    }
    .fh-pet-left {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 600;
      font-size: 0.95rem;
    }
    .fh-pet-check {
      width: 19px;
      height: 19px;
      pointer-events: none;
      flex-shrink: 0;
    }
    .fh-pet-stamp {
      font-size: 0.84rem;
      font-weight: 600;
      color: var(--fh-muted);
      white-space: nowrap;
    }
    .fh-pet-row.is-fed .fh-pet-stamp {
      color: var(--fh-text);
    }

    #fhPetWhoBackdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.48);
      display: none;
      align-items: center;
      justify-content: center;
      z-index: 9999;
      padding: 16px;
    }
    #fhPetWhoBackdrop.open {
      display: flex;
    }
    #fhPetWhoCard {
      width: 100%;
      max-width: 340px;
      background: var(--fh-surface);
      color: var(--fh-text);
      border: 1px solid var(--fh-border);
      border-radius: 16px;
      padding: 18px;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);
    }
    #fhPetWhoTitle {
      margin: 0 0 4px;
      font-size: 1.08rem;
    }
    #fhPetWhoSub {
      margin: 0 0 14px;
      font-size: 0.86rem;
      color: var(--fh-muted);
    }
    #fhPetWhoGrid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-bottom: 12px;
    }
    .fh-pet-person-btn {
      padding: 10px 12px !important;
      border-radius: 10px !important;
      font-weight: 700;
      cursor: pointer;
    }
    #fhPetWhoCancel {
      width: 100%;
      padding: 9px 12px !important;
      border-radius: 10px !important;
      cursor: pointer;
    }
  `;
  document.head.appendChild(style);
}

function ensureCard() {
  let card = document.getElementById('fhPetCenterCard');
  if (card) return card;

  card = document.createElement('section');
  card.id = 'fhPetCenterCard';
  card.className = 'card';
  card.dataset.tab = 'pets';
  card.innerHTML = `
    <h2>Pet Center</h2>
    <div class="fh-pet-subhead">Pets Fed</div>
    <div class="fh-pet-list" id="fhPetList"></div>
  `;

  const grocCard = document.querySelector('section[data-tab="groceries"]');
  const notesCard = document.querySelector('section[data-tab="notes"]');
  const anchor = grocCard || notesCard;
  if (anchor && anchor.parentNode) {
    anchor.parentNode.insertBefore(card, anchor);
  } else {
    (document.querySelector('main') || document.body).appendChild(card);
  }
  return card;
}

function ensurePicker() {
  let backdrop = document.getElementById('fhPetWhoBackdrop');
  if (backdrop) return backdrop;

  backdrop = document.createElement('div');
  backdrop.id = 'fhPetWhoBackdrop';
  backdrop.innerHTML = `
    <div id="fhPetWhoCard" role="dialog" aria-modal="true" aria-labelledby="fhPetWhoTitle">
      <h3 id="fhPetWhoTitle">Mark as fed?</h3>
      <p id="fhPetWhoSub">Tap your name to lock it in for today.</p>
      <div id="fhPetWhoGrid">
        ${PEOPLE.map((p) => `<button type="button" class="fh-pet-person-btn" data-initials="${p.initials}">${p.name} (${p.initials})</button>`).join('')}
      </div>
      <button type="button" id="fhPetWhoCancel">Cancel</button>
    </div>
  `;
  document.body.appendChild(backdrop);

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop || e.target.id === 'fhPetWhoCancel') {
      pendingSlot = null;
      backdrop.classList.remove('open');
      return;
    }
    const btn = e.target.closest('.fh-pet-person-btn');
    if (btn && pendingSlot) {
      const slot = pendingSlot;
      const initials = btn.dataset.initials;
      pendingSlot = null;
      backdrop.classList.remove('open');
      savePetFeeding(slot, initials);
    }
  });

  return backdrop;
}

function render() {
  ensureCard();
  const list = document.getElementById('fhPetList');
  if (!list) return;

  list.innerHTML = SLOTS.map(({ key, label }) => {
    const rec = petFeedings[key] || null;
    const stamp = rec ? `${formatTime(rec.fed_at)} • ${rec.fed_by}` : 'Not yet';
    return `
      <div class="fh-pet-row ${rec ? 'is-fed' : ''}" data-slot="${key}" role="button" tabindex="0">
        <div class="fh-pet-left">
          <input type="checkbox" class="fh-pet-check" ${rec ? 'checked' : ''} readonly tabindex="-1" />
          <span>${label}</span>
        </div>
        <span class="fh-pet-stamp">${stamp}</span>
      </div>
    `;
  }).join('');

  list.querySelectorAll('.fh-pet-row').forEach((row) => {
    row.addEventListener('click', async () => {
      const slotKey = row.dataset.slot;
      const slotObj = SLOTS.find((s) => s.key === slotKey);
      const rec = petFeedings[slotKey];

      if (rec) {
        const ok = await fhConfirmDelete(`Undo "${slotObj?.label || slotKey}" feeding (${rec.fed_by})?`, 'Undo Feeding?');
        if (!ok) return;
        await deletePetFeeding(slotKey);
        return;
      }

      pendingSlot = slotKey;
      const titleEl = document.getElementById('fhPetWhoTitle');
      if (titleEl) titleEl.textContent = `Mark ${slotObj?.label || slotKey} as fed?`;
      ensurePicker().classList.add('open');
    });
  });
}

async function loadPetFeedings() {
  try {
    const today = localToday();
    const rows = (await api(`pet_feedings?feed_date=eq.${today}&select=*`)) || [];
    const map = {};
    rows.forEach((r) => {
      map[r.meal_slot] = r;
    });
    petFeedings = map;
    render();
  } catch (err) {
    console.warn('Could not load pet feedings:', err);
    render();
  }
}

async function savePetFeeding(slotKey, initials) {
  const today = localToday();
  const payload = {
    feed_date: today,
    meal_slot: slotKey,
    fed_by: initials,
    fed_at: new Date().toISOString()
  };
  petFeedings[slotKey] = payload;
  render();

  try {
    await api('pet_feedings?on_conflict=feed_date,meal_slot', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
      body: JSON.stringify(payload)
    });
    await loadPetFeedings();
  } catch (err) {
    console.warn('Could not save pet feeding:', err);
  }
}

async function deletePetFeeding(slotKey) {
  const today = localToday();
  delete petFeedings[slotKey];
  render();

  try {
    await api(`pet_feedings?feed_date=eq.${today}&meal_slot=eq.${encodeURIComponent(slotKey)}`, {
      method: 'DELETE'
    });
  } catch (err) {
    console.warn('Could not undo pet feeding:', err);
  }
}

export function initPetsModule() {
  injectStyles();
  ensureCard();
  ensurePicker();
  render();
  loadPetFeedings();
  setInterval(loadPetFeedings, 15000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) loadPetFeedings();
  });
}
