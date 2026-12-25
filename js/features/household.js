import { api, getHouseholdId } from '../db.js';
import { STORAGE_KEYS } from '../config.js';

export function generateInviteCode(prefix = 'FAM') {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part = '';
  for (let i = 0; i < 6; i++) {
    part += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}-${part}`;
}

export function setActiveHouseholdId(householdId) {
  if (!householdId) return;
  try {
    localStorage.setItem(STORAGE_KEYS.householdId, String(householdId));
  } catch {}
}

export async function fetchCurrentHousehold() {
  const hid = getHouseholdId();
  if (!hid) return null;
  const rows = await api(`households?id=eq.${encodeURIComponent(hid)}&select=*`);
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

export async function createHousehold(name, ownerProfileId = null) {
  const cleanName = String(name || '').trim() || 'My Family';
  const invite_code = generateInviteCode();
  const rows = await api('households', {
    method: 'POST',
    body: JSON.stringify({
      name: cleanName,
      invite_code,
      owner_profile_id: ownerProfileId || null,
      settings: {}
    })
  });
  const created = Array.isArray(rows) && rows[0] ? rows[0] : null;
  if (created && created.id) {
    setActiveHouseholdId(created.id);
  }
  return created;
}

export async function joinHouseholdByCode(code) {
  const cleanCode = String(code || '').trim().toUpperCase();
  if (!cleanCode) return null;
  const rows = await api(`households?invite_code=eq.${encodeURIComponent(cleanCode)}&select=*`);
  const found = Array.isArray(rows) && rows[0] ? rows[0] : null;
  if (found && found.id) {
    setActiveHouseholdId(found.id);
  }
  return found;
}

export function getHouseholdFlag(household, key, defaultValue = true) {
  const settings = household && typeof household.settings === 'object' && household.settings ? household.settings : {};
  return typeof settings[key] === 'boolean' ? settings[key] : defaultValue;
}

export async function updateHouseholdSettings(patch = {}) {
  const current = await fetchCurrentHousehold();
  if (!current || !current.id) return null;
  const nextSettings = { ...(current.settings || {}), ...patch };
  const rows = await api(`households?id=eq.${encodeURIComponent(current.id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ settings: nextSettings })
  });
  return Array.isArray(rows) && rows[0] ? rows[0] : { ...current, settings: nextSettings };
}
