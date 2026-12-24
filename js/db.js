import { SUPABASE_URL, SUPABASE_KEY, DEFAULT_HOUSEHOLD_ID, STORAGE_KEYS } from './config.js';

const BASE_HEADERS = {
  apikey: SUPABASE_KEY,
  Authorization: 'Bearer ' + SUPABASE_KEY,
  'Content-Type': 'application/json',
  Prefer: 'return=representation'
};

export function getHouseholdId() {
  try {
    return localStorage.getItem(STORAGE_KEYS.householdId) || DEFAULT_HOUSEHOLD_ID;
  } catch {
    return DEFAULT_HOUSEHOLD_ID;
  }
}

export async function api(path, opts = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...opts,
    headers: { ...BASE_HEADERS, ...(opts.headers || {}) }
  });
  if (!res.ok) throw new Error(await res.text());
  return res.status === 204 ? null : res.json();
}

export async function loadCoreData() {
  const hid = getHouseholdId();
  const [dinners, groceries, notes, statuses, profiles, todoLists, reactions] = await Promise.all([
    api(`dinners?household_id=eq.${hid}&select=*`),
    api(`groceries?household_id=eq.${hid}&select=*&order=created_at.desc`),
    api(`notes?household_id=eq.${hid}&select=*&order=created_at.desc`),
    api(`household_status?household_id=eq.${hid}&select=*`),
    api(`profiles?household_id=eq.${hid}&select=*&order=created_at.asc`),
    api(`todo_lists?household_id=eq.${hid}&select=*&order=sort_order.asc,created_at.asc`),
    api(`item_reactions?household_id=eq.${hid}&select=*`)
  ]);
  return {
    dinners: Object.fromEntries((dinners || []).map((r) => [r.date, r])),
    groceries: groceries || [],
    notes: notes || [],
    statuses: Object.fromEntries((statuses || []).map((r) => [r.person, r.status])),
    profiles: profiles || [],
    todoLists: todoLists || [],
    reactions: reactions || []
  };
}

export async function createProfile({ name, color = '#3b82f6', avatar_emoji = '🙂', role = 'member' }) {
  const rows = await api('profiles', {
    method: 'POST',
    body: JSON.stringify({ household_id: getHouseholdId(), name, color, avatar_emoji, role })
  });
  return rows && rows[0] ? rows[0] : null;
}

export async function deleteProfile(id) {
  await api(`profiles?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function createTodoList({ title, color = '#d97706', sort_order = 0 }) {
  const rows = await api('todo_lists', {
    method: 'POST',
    body: JSON.stringify({ household_id: getHouseholdId(), title, color, sort_order })
  });
  return rows && rows[0] ? rows[0] : null;
}

export async function renameTodoList(id, title) {
  const rows = await api(`todo_lists?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ title })
  });
  return rows && rows[0] ? rows[0] : null;
}

export async function deleteTodoList(id) {
  await api(`todo_lists?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
}
