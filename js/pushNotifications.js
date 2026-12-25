import { api } from './db.js';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export async function registerHouseholdPush(person, vapidPublicKey) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !vapidPublicKey) return null;
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return null;

  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapidPublicKey)
  });

  const json = sub.toJSON();
  await api('push_subscriptions?on_conflict=endpoint', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({
      person,
      endpoint: json.endpoint,
      p256dh: json.keys?.p256dh || '',
      auth: json.keys?.auth || '',
      updated_at: new Date().toISOString()
    })
  });
  return sub;
}
const REACT_PREF_KEY = 'fh_push_notice_reactions_v1';
const lastReactionPingAt = new Map();

export function getNoticeReactionAlertsEnabled(profileId) {
  try {
    const raw = JSON.parse(localStorage.getItem(REACT_PREF_KEY) || '{}');
    const key = profileId ? String(profileId) : 'default';
    return raw[key] !== false;
  } catch {
    return true;
  }
}

export function setNoticeReactionAlertsEnabled(profileId, enabled) {
  try {
    const raw = JSON.parse(localStorage.getItem(REACT_PREF_KEY) || '{}');
    const key = profileId ? String(profileId) : 'default';
    raw[key] = Boolean(enabled);
    localStorage.setItem(REACT_PREF_KEY, JSON.stringify(raw));
  } catch {}
}

export function shouldNotifyNoticeReaction({ authorProfileId, reactorProfileId, isNewReaction, itemId, debounceMs = 4000 }) {
  if (!isNewReaction) return false;
  if (!authorProfileId || !reactorProfileId) return false;
  if (String(authorProfileId) === String(reactorProfileId)) return false;
  if (!getNoticeReactionAlertsEnabled(authorProfileId)) return false;
  const key = `${authorProfileId}:${itemId || ''}`;
  const now = Date.now();
  const prev = lastReactionPingAt.get(key) || 0;
  if (now - prev < debounceMs) return false;
  lastReactionPingAt.set(key, now);
  return true;
}
