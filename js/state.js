import { DEFAULT_HOUSEHOLD_ID, STORAGE_KEYS } from './config.js';

const listeners = new Set();

export const state = {
  householdId: localStorage.getItem(STORAGE_KEYS.householdId) || DEFAULT_HOUSEHOLD_ID,
  activeProfileId: localStorage.getItem(STORAGE_KEYS.activeProfileId) || null,
  theme: localStorage.getItem(STORAGE_KEYS.theme) || 'parchment',
  profiles: [],
  todoLists: [],
  dinners: {},
  groceries: [],
  notes: [],
  statuses: {},
  reactions: []
};

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notify() {
  listeners.forEach((fn) => fn(state));
}

export function setActiveProfile(profileId) {
  state.activeProfileId = profileId || null;
  try {
    if (profileId) localStorage.setItem(STORAGE_KEYS.activeProfileId, profileId);
    else localStorage.removeItem(STORAGE_KEYS.activeProfileId);
  if (typeof window !== 'undefined' && typeof window.fhSyncPushPrefs === 'function') window.fhSyncPushPrefs({});
  } catch {}
  notify();
}

export function getActiveProfile() {
  return state.profiles.find((p) => p.id === state.activeProfileId) || null;
}

export function setTheme(themeName) {
  state.theme = themeName || 'parchment';
  document.documentElement.dataset.theme = state.theme;
  try {
    localStorage.setItem(STORAGE_KEYS.theme, state.theme);
  } catch {}
  notify();
}
