import { state, setActiveProfile } from '../state.js';
import {
  updateProfile,
  fetchProfileLists,
  createProfileList,
  deleteProfileList,
  fetchListItems,
  addListItem,
  setListItemClaimed,
  deleteListItem
} from '../features/wishLists.js';
import { fhConfirmDelete } from './confirmModal.js';
import { emitWishListCreatedAlert } from '../pushNotifications.js';
import { openSettingsModal } from './settingsModal.js';

const EMOJIS = [
  '\u{1F642}', '\u{1F60E}', '\u{1F469}', '\u{1F468}', '\u{1F9D1}',
  '\u{1F467}', '\u{1F466}', '\u{1F43E}', '\u2B50', '\u{1F525}',
  '\u{1F384}', '\u{1F381}'
];

const COLORS = [
  { hex: '#3b82f6', label: 'Blue' },
  { hex: '#10b981', label: 'Green' },
  { hex: '#f59e0b', label: 'Amber' },
  { hex: '#ec4899', label: 'Pink' },
  { hex: '#8b5cf6', label: 'Purple' },
  { hex: '#ef4444', label: 'Red' }
];

const KIND_ICONS = {
  christmas: '\u{1F384}',
  birthday: '\u{1F382}',
  custom: '\u{1F381}'
};

let currentProfileId = null;
let editingProfile = false;
let addingList = false;
let expandedAddItemListId = null;
let cachedLists = [];
let cachedItemsByList = {};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeUrl(raw) {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) return `https://${trimmed}`;
  return null;
}

function injectStyles() {
  if (document.getElementById('fhProfileDrawerStyles')) return;
  const style = document.createElement('style');
  style.id = 'fhProfileDrawerStyles';
  style.textContent = `
    #fhDrawerBackdrop {
      position: fixed;
      inset: 0;
      z-index: 9999;
      display: none;
      justify-content: flex-end;
      background: rgba(15, 23, 42, 0.58);
      backdrop-filter: blur(3px);
    }
    #fhDrawerBackdrop.open { display: flex; }
    #fhDrawerPanel {
      width: 100%;
      max-width: 440px;
      height: 100%;
      overflow-y: auto;
      background: var(--fh-surface, #ffffff);
      color: var(--fh-text, #111827);
      border-left: 1px solid var(--fh-border, #d1d5db);
      padding: 18px;
      box-shadow: -8px 0 28px rgba(0,0,0,0.22);
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .fh-dr-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--fh-border, #e2e8f0);
    }
    .fh-dr-title {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .fh-dr-avatar {
      width: 42px;
      height: 42px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 1.35rem;
      color: #fff;
      flex-shrink: 0;
    }
    .fh-dr-name {
      font-size: 1.12rem;
      font-weight: 700;
      margin: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .fh-dr-meta {
      font-size: 0.8rem;
      color: var(--fh-muted, #64748b);
    }
    .fh-dr-box {
      padding: 12px;
      border-radius: 12px;
      border: 1px solid var(--fh-border, #cbd5e1);
      background: var(--fh-surface-alt, #f8fafc);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .fh-dr-label {
      font-size: 0.76rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--fh-muted, #64748b);
    }
    .fh-dr-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .fh-dr-row input, .fh-dr-row select {
      flex: 1;
      min-width: 0;
      padding: 7px 10px;
      border-radius: 8px;
      border: 1px solid var(--fh-border, #cbd5e1);
      font-size: 0.88rem;
    }
    .fh-dr-swatches {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .fh-dr-emoji-btn {
      width: 34px;
      height: 34px;
      border-radius: 8px;
      border: 1px solid var(--fh-border, #cbd5e1);
      background: var(--fh-surface, #fff);
      font-size: 1.05rem;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
    }
    .fh-dr-emoji-btn.active {
      border-color: var(--fh-accent, #3b82f6);
      box-shadow: 0 0 0 2px var(--fh-accent-soft, rgba(59,130,246,0.25));
    }
    .fh-dr-color-btn {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      border: 2px solid transparent;
      cursor: pointer;
      padding: 0;
    }
    .fh-dr-color-btn.active {
      border-color: var(--fh-text, #111827);
      transform: scale(1.1);
    }
    .fh-dr-list-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .fh-dr-badge {
      font-size: 0.72rem;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--fh-border, #e2e8f0);
      color: var(--fh-text, #111827);
    }
    .fh-dr-item {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 8px;
      background: var(--fh-surface, #fff);
      border: 1px solid var(--fh-border, #e2e8f0);
    }
    .fh-dr-item-title {
      font-weight: 600;
      font-size: 0.9rem;
      word-break: break-word;
    }
    .fh-dr-item-sub {
      font-size: 0.8rem;
      color: var(--fh-muted, #64748b);
      margin-top: 2px;
      word-break: break-word;
    }
    .fh-dr-item-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .fh-dr-empty {
      font-size: 0.86rem;
      color: var(--fh-muted, #64748b);
      text-align: center;
      padding: 12px 6px;
    }
  `;
  document.head.appendChild(style);
}

function ensureBackdrop() {
  injectStyles();
  let bd = document.getElementById('fhDrawerBackdrop');
  if (!bd) {
    bd = document.createElement('div');
    bd.id = 'fhDrawerBackdrop';
    bd.innerHTML = '<div id="fhDrawerPanel" role="dialog" aria-modal="true"></div>';
    bd.addEventListener('click', (e) => {
      if (e.target === bd) closeProfileDrawer();
    });
    document.body.appendChild(bd);
  }
  return bd;
}

export function closeProfileDrawer() {
  const bd = document.getElementById('fhDrawerBackdrop');
  if (bd) bd.classList.remove('open');
  editingProfile = false;
  addingList = false;
  expandedAddItemListId = null;
}

function getProfileById(id) {
  return (state.profiles || []).find((p) => p.id === id) || null;
}

async function loadDrawerData(profileId) {
  cachedLists = await fetchProfileLists(profileId, state.activeProfileId || null);
  cachedItemsByList = {};
  await Promise.all(
    cachedLists.map(async (list) => {
      cachedItemsByList[list.id] = await fetchListItems(list.id);
    })
  );
}

function renderDrawer() {
  const panel = document.getElementById('fhDrawerPanel');
  if (!panel) return;
  const profile = getProfileById(currentProfileId);
  if (!profile) {
    panel.innerHTML = '<div class="fh-dr-empty">Profile not found.</div>';
    return;
  }

  const viewerId = state.activeProfileId || null;
  const isOwner = Boolean(viewerId && viewerId === profile.id);
  const canEdit = !viewerId || isOwner;
  const metaParts = [];
  if (profile.role) metaParts.push(profile.role);
  if (profile.birthday) metaParts.push(`Birthday: ${profile.birthday}`);

  const editFormHtml = editingProfile ? `
    <form class="fh-dr-box" id="fhEditProfileForm">
      <div class="fh-dr-label">Edit Profile</div>
      <div class="fh-dr-row">
        <input type="text" id="fhEpName" value="${esc(profile.name)}" placeholder="Name" required maxlength="24" />
      </div>
      <div class="fh-dr-row">
        <input type="text" id="fhEpRole" value="${esc(profile.role || '')}" placeholder="Role (e.g., Mom, Dad, Kid)" maxlength="24" />
        <input type="date" id="fhEpBirthday" value="${esc(profile.birthday || '')}" title="Birthday" />
      </div>
      <div>
        <div class="fh-dr-label" style="margin-bottom:6px">Avatar</div>
        <div class="fh-dr-swatches" id="fhEpEmojiPick">
          ${EMOJIS.map((em) => `
            <button type="button" class="fh-dr-emoji-btn ${(profile.avatar_emoji || '\u{1F642}') === em ? 'active' : ''}" data-ep-emoji="${em}">${em}</button>
          `).join('')}
        </div>
        <input type="hidden" id="fhEpEmojiVal" value="${esc(profile.avatar_emoji || '\u{1F642}')}" />
      </div>
      <div>
        <div class="fh-dr-label" style="margin-bottom:6px">Color</div>
        <div class="fh-dr-swatches" id="fhEpColorPick">
          ${COLORS.map((c) => `
            <button type="button" class="fh-dr-color-btn ${(profile.color || '#3b82f6') === c.hex ? 'active' : ''}" data-ep-color="${c.hex}" title="${c.label}" style="background:${c.hex}"></button>
          `).join('')}
        </div>
        <input type="hidden" id="fhEpColorVal" value="${esc(profile.color || '#3b82f6')}" />
      </div>
      <div class="fh-dr-row" style="justify-content:flex-end">
        <button type="button" id="fhEpCancel">Cancel</button>
        <button type="submit" class="primary">Save Profile</button>
      </div>
    </form>
  ` : '';

  const newListFormHtml = addingList ? `
    <form class="fh-dr-box" id="fhNewListForm">
      <div class="fh-dr-label">New Wish List</div>
      <div class="fh-dr-row">
        <input type="text" id="fhNlTitle" placeholder="List name (e.g., Christmas 2026)" required maxlength="50" />
      </div>
      <div class="fh-dr-row">
        <select id="fhNlKind">
          <option value="christmas">${KIND_ICONS.christmas} Christmas</option>
          <option value="birthday">${KIND_ICONS.birthday} Birthday</option>
          <option value="custom">${KIND_ICONS.custom} Custom</option>
        </select>
        <select id="fhNlVis">
          <option value="household">Household (Everyone)</option>
          ${isOwner ? '<option value="private">Private (Only Me)</option>' : ''}
        </select>
      </div>
      <div class="fh-dr-row" style="justify-content:flex-end">
        <button type="button" id="fhNlCancel">Cancel</button>
        <button type="submit" class="primary">Create List</button>
      </div>
    </form>
  ` : '';

  const listsHtml = cachedLists.length
    ? cachedLists.map((list) => {
        const items = cachedItemsByList[list.id] || [];
        const icon = KIND_ICONS[list.kind] || KIND_ICONS.custom;
        const itemsHtml = items.length
          ? items.map((item) => {
              const link = safeUrl(item.url);
              const claimedBy = item.claimed_by_profile_id ? getProfileById(item.claimed_by_profile_id) : null;
              const claimedByMe = Boolean(viewerId && item.claimed_by_profile_id === viewerId);

              let claimBtnHtml = '';
              if (!isOwner && viewerId) {
                if (claimedByMe) {
                  claimBtnHtml = `<button type="button" data-unclaim-item="${item.id}" title="Unclaim">Claimed &#10003;</button>`;
                } else if (item.claimed_by_profile_id) {
                  claimBtnHtml = `<span class="fh-dr-badge">Claimed${claimedBy ? ` by ${esc(claimedBy.name)}` : ''}</span>`;
                } else {
                  claimBtnHtml = `<button type="button" data-claim-item="${item.id}">Claim</button>`;
                }
              }

              return `
                <div class="fh-dr-item">
                  <div style="min-width:0;flex:1">
                    <div class="fh-dr-item-title">
                      ${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">${esc(item.title)}</a>` : esc(item.title)}
                    </div>
                    ${item.notes ? `<div class="fh-dr-item-sub">${esc(item.notes)}</div>` : ''}
                  </div>
                  <div class="fh-dr-item-actions">
                    ${claimBtnHtml}
                    ${canEdit ? `<button type="button" data-del-item="${item.id}" title="Delete item">&#10005;</button>` : ''}
                  </div>
                </div>
              `;
            }).join('')
          : '<div class="fh-dr-empty" style="padding:6px">No items yet.</div>';

        const addItemForm = expandedAddItemListId === list.id ? `
          <form class="fh-dr-box" style="padding:8px" data-add-item-form="${list.id}">
            <div class="fh-dr-row">
              <input type="text" name="title" placeholder="Gift or item name" required maxlength="80" />
            </div>
            <div class="fh-dr-row">
              <input type="text" name="url" placeholder="Link (optional)" maxlength="300" />
            </div>
            <div class="fh-dr-row">
              <input type="text" name="notes" placeholder="Size, color, notes (optional)" maxlength="140" />
            </div>
            <div class="fh-dr-row" style="justify-content:flex-end">
              <button type="button" data-cancel-add-item>Cancel</button>
              <button type="submit" class="primary">Add Item</button>
            </div>
          </form>
        ` : '';

        return `
          <div class="fh-dr-box">
            <div class="fh-dr-list-head">
              <div style="display:flex;align-items:center;gap:6px;min-width:0">
                <span>${icon}</span>
                <strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(list.title)}</strong>
                ${list.visibility === 'private' ? '<span class="fh-dr-badge">Private</span>' : ''}
              </div>
              <div style="display:flex;align-items:center;gap:6px">
                ${canEdit ? `<button type="button" data-open-add-item="${list.id}">+ Item</button>` : ''}
                ${canEdit ? `<button type="button" data-del-list="${list.id}" data-del-list-title="${esc(list.title)}" title="Delete list">&#128465;&#65039;</button>` : ''}
              </div>
            </div>
            ${addItemForm}
            <div style="display:flex;flex-direction:column;gap:6px">${itemsHtml}</div>
          </div>
        `;
      }).join('')
    : '<div class="fh-dr-empty">No wish lists yet. Tap "+ New List" to start one!</div>';

  panel.innerHTML = `
    <div class="fh-dr-head">
      <div class="fh-dr-title">
        <div class="fh-dr-avatar" style="background:${esc(profile.color || '#3b82f6')}">${profile.avatar_emoji || '\u{1F642}'}</div>
        <div style="min-width:0">
          <h3 class="fh-dr-name">${esc(profile.name)}</h3>
          ${metaParts.length ? `<div class="fh-dr-meta">${esc(metaParts.join(' \u2022 '))}</div>` : ''}
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:6px">
        ${isOwner ? '<button type="button" id="fhDrSettingsBtn" title="Personal &amp; Device Settings">&#9881;&#65039; Settings</button>' : ''}
          ${canEdit ? `<button type="button" id="fhDrEditBtn">${editingProfile ? 'Done' : 'Edit'}</button>` : ''}
        <button type="button" id="fhDrCloseBtn">&#10005;</button>
      </div>
    </div>

    ${editFormHtml}

    <div class="fh-dr-list-head">
      <div class="fh-dr-label">Wish Lists</div>
      ${canEdit ? `<button type="button" id="fhDrNewListBtn">${addingList ? 'Cancel' : '+ New List'}</button>` : ''}
    </div>

    ${newListFormHtml}
    ${listsHtml}
  `;

  panel.querySelector('#fhDrCloseBtn')?.addEventListener('click', closeProfileDrawer);
  panel.querySelector('#fhDrSettingsBtn')?.addEventListener('click', () => { closeProfileDrawer(); openSettingsModal('personal'); });

  panel.querySelector('#fhDrEditBtn')?.addEventListener('click', () => {
    editingProfile = !editingProfile;
    renderDrawer();
  });

  panel.querySelector('#fhEpCancel')?.addEventListener('click', () => {
    editingProfile = false;
    renderDrawer();
  });

  panel.querySelectorAll('[data-ep-emoji]').forEach((btn) => {
    btn.addEventListener('click', () => {
      panel.querySelector('#fhEpEmojiVal').value = btn.dataset.epEmoji;
      panel.querySelectorAll('[data-ep-emoji]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  panel.querySelectorAll('[data-ep-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      panel.querySelector('#fhEpColorVal').value = btn.dataset.epColor;
      panel.querySelectorAll('[data-ep-color]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  panel.querySelector('#fhEditProfileForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = panel.querySelector('#fhEpName').value.trim();
    if (!name) return;
    const role = panel.querySelector('#fhEpRole').value.trim() || null;
    const birthday = panel.querySelector('#fhEpBirthday').value || null;
    const avatar_emoji = panel.querySelector('#fhEpEmojiVal').value;
    const color = panel.querySelector('#fhEpColorVal').value;
    try {
      const updated = await updateProfile(profile.id, { name, role, birthday, avatar_emoji, color });
      if (updated) {
        const idx = state.profiles.findIndex((p) => p.id === profile.id);
        if (idx >= 0) state.profiles[idx] = updated;
        /* keep active device identity unchanged after peeking */
      }
      editingProfile = false;
      renderDrawer();
    } catch (err) {
      alert('Could not update profile: ' + err.message);
    }
  });

  panel.querySelector('#fhDrNewListBtn')?.addEventListener('click', () => {
    addingList = !addingList;
    renderDrawer();
  });

  panel.querySelector('#fhNlCancel')?.addEventListener('click', () => {
    addingList = false;
    renderDrawer();
  });

  panel.querySelector('#fhNewListForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = panel.querySelector('#fhNlTitle').value.trim();
    const kind = panel.querySelector('#fhNlKind').value;
    const visibility = panel.querySelector('#fhNlVis').value;
    if (!title) return;
    try {
      const created = await createProfileList({ profile_id: profile.id, title, kind, visibility });
      if (created) {
        emitWishListCreatedAlert({ creatorProfileId: profile.id, creatorName: profile.name, kind, title, visibility });
        addingList = false;
        await loadDrawerData(profile.id);
        renderDrawer();
      }
    } catch (err) {
      alert('Could not create list: ' + err.message);
    }
  });

  panel.querySelectorAll('[data-open-add-item]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lid = btn.dataset.openAddItem;
      expandedAddItemListId = expandedAddItemListId === lid ? null : lid;
      renderDrawer();
    });
  });

  panel.querySelectorAll('[data-cancel-add-item]').forEach((btn) => {
    btn.addEventListener('click', () => {
      expandedAddItemListId = null;
      renderDrawer();
    });
  });

  panel.querySelectorAll('[data-add-item-form]').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const listId = form.dataset.addItemForm;
      const title = form.querySelector('[name="title"]').value.trim();
      const url = form.querySelector('[name="url"]').value.trim() || null;
      const notes = form.querySelector('[name="notes"]').value.trim() || null;
      if (!title) return;
      try {
        await addListItem({ list_id: listId, title, url, notes });
        expandedAddItemListId = null;
        await loadDrawerData(profile.id);
        renderDrawer();
      } catch (err) {
        alert('Could not add item: ' + err.message);
      }
    });
  });

  panel.querySelectorAll('[data-del-list]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const listId = btn.dataset.delList;
      const title = btn.dataset.delListTitle || 'this list';
      const ok = await fhConfirmDelete(`Delete "${title}" and all its items?`, 'Delete?');
      if (!ok) return;
      try {
        await deleteProfileList(listId);
        await loadDrawerData(profile.id);
        renderDrawer();
      } catch (err) {
        alert('Could not delete list: ' + err.message);
      }
    });
  });

  panel.querySelectorAll('[data-del-item]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await deleteListItem(btn.dataset.delItem);
        await loadDrawerData(profile.id);
        renderDrawer();
      } catch (err) {
        alert('Could not delete item: ' + err.message);
      }
    });
  });

  panel.querySelectorAll('[data-claim-item]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!viewerId) return;
      try {
        await setListItemClaimed(btn.dataset.claimItem, viewerId);
        await loadDrawerData(profile.id);
        renderDrawer();
      } catch (err) {
        alert('Could not claim item: ' + err.message);
      }
    });
  });

  panel.querySelectorAll('[data-unclaim-item]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await setListItemClaimed(btn.dataset.unclaimItem, null);
        await loadDrawerData(profile.id);
        renderDrawer();
      } catch (err) {
        alert('Could not unclaim item: ' + err.message);
      }
    });
  });
}

export async function openProfileDrawer(profileId) {
  if (!profileId) return;
  const bd = ensureBackdrop();
  currentProfileId = profileId;
  editingProfile = false;
  addingList = false;
  expandedAddItemListId = null;

  const panel = document.getElementById('fhDrawerPanel');
  if (panel) panel.innerHTML = '<div class="fh-dr-empty">Loading profile...</div>';
  bd.classList.add('open');

  try {
    await loadDrawerData(profileId);
    renderDrawer();
  } catch (err) {
    if (panel) panel.innerHTML = `<div class="fh-dr-empty">Could not load profile: ${esc(err.message)}</div>`;
  }
}
