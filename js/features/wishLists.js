import { api, getHouseholdId } from '../db.js';

export async function updateProfile(profileId, patch = {}) {
  if (!profileId) return null;
  const hid = getHouseholdId();
  const payload = {};
  if (typeof patch.name === 'string') payload.name = patch.name.trim();
  if (typeof patch.avatar_emoji === 'string') payload.avatar_emoji = patch.avatar_emoji;
  if (typeof patch.color === 'string') payload.color = patch.color;
  if ('role' in patch) payload.role = patch.role ? String(patch.role).trim() : null;
  if ('birthday' in patch) payload.birthday = patch.birthday ? String(patch.birthday).trim() : null;

  const rows = await api(
    `profiles?id=eq.${encodeURIComponent(profileId)}&household_id=eq.${encodeURIComponent(hid)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }
  );
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

export async function fetchProfileLists(profileId, viewerProfileId = null) {
  if (!profileId) return [];
  const hid = getHouseholdId();
  const rows = await api(
    `profile_lists?household_id=eq.${encodeURIComponent(hid)}&profile_id=eq.${encodeURIComponent(profileId)}&select=*&order=created_at.desc`
  );
  const list = Array.isArray(rows) ? rows : [];
  const isOwner = Boolean(viewerProfileId && viewerProfileId === profileId);
  return list.filter((l) => l.visibility !== 'private' || isOwner);
}

export async function createProfileList({ profile_id, title, kind = 'custom', visibility = 'household' }) {
  const cleanTitle = String(title || '').trim();
  if (!profile_id || !cleanTitle) return null;
  const hid = getHouseholdId();
  const rows = await api('profile_lists', {
    method: 'POST',
    body: JSON.stringify({
      household_id: hid,
      profile_id,
      title: cleanTitle,
      kind,
      visibility
    })
  });
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

export async function deleteProfileList(listId) {
  if (!listId) return;
  const hid = getHouseholdId();
  await api(
    `profile_lists?id=eq.${encodeURIComponent(listId)}&household_id=eq.${encodeURIComponent(hid)}`,
    { method: 'DELETE' }
  );
}

export async function fetchListItems(listId) {
  if (!listId) return [];
  const hid = getHouseholdId();
  const rows = await api(
    `profile_list_items?household_id=eq.${encodeURIComponent(hid)}&list_id=eq.${encodeURIComponent(listId)}&select=*&order=created_at.asc`
  );
  return Array.isArray(rows) ? rows : [];
}

export async function addListItem({ list_id, title, notes = null, url = null }) {
  const cleanTitle = String(title || '').trim();
  if (!list_id || !cleanTitle) return null;
  const hid = getHouseholdId();
  const rows = await api('profile_list_items', {
    method: 'POST',
    body: JSON.stringify({
      household_id: hid,
      list_id,
      title: cleanTitle,
      notes: notes ? String(notes).trim() : null,
      url: url ? String(url).trim() : null
    })
  });
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

export async function setListItemClaimed(itemId, claimedByProfileId = null) {
  if (!itemId) return null;
  const hid = getHouseholdId();
  const rows = await api(
    `profile_list_items?id=eq.${encodeURIComponent(itemId)}&household_id=eq.${encodeURIComponent(hid)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ claimed_by_profile_id: claimedByProfileId || null })
    }
  );
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

export async function deleteListItem(itemId) {
  if (!itemId) return;
  const hid = getHouseholdId();
  await api(
    `profile_list_items?id=eq.${encodeURIComponent(itemId)}&household_id=eq.${encodeURIComponent(hid)}`,
    { method: 'DELETE' }
  );
}
