// Push notifications in v2 (PLAN.md 9.1, 4g-2 → C3): Firebase Cloud Messaging on the
// site's Service Worker (src/sw.ts, scope = the site root), the token saved where v1
// saves it (users/{uid}/fcmTokens/{token}), so the deployed functions keep sending to
// it. Since the cutover this worker is the registration v1's tokens were made on, so
// devices that turned notifications on in v1 keep getting them without doing anything.
// Loaded only when someone turns notifications on.
import { doc, setDoc } from 'firebase/firestore';
import { appRootUrl } from '@/lib/app-root';
import { db, app } from './firebase';

/** v1 core.js VAPID_KEY: the project's public Web Push key (public by design). */
const VAPID_KEY = 'BKEWA7plEmqtfgKPW2fa95bRvJm3dwygOWXOVFSKzHvjDJMZu8-m45-wJedy1sVoBV2bK78fC03xaAnNzDSeDok';

export type PushTokenResult =
  | { ok: true; token: string }
  | { ok: false; reason: 'unsupported' | 'noWorker' | 'noToken' };

/** The Service Worker that controls this page: v2's, at the site root. */
async function siteWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration(appRootUrl());
  return registration?.active ? registration : null;
}

/** A token for this device; the permission must already be granted. */
export async function pushToken(): Promise<PushTokenResult> {
  const { getMessaging, getToken, isSupported } = await import('firebase/messaging');
  if (!(await isSupported().catch(() => false))) return { ok: false, reason: 'unsupported' };
  const registration = await siteWorker();
  if (!registration) return { ok: false, reason: 'noWorker' };
  const token = await getToken(getMessaging(app), { vapidKey: VAPID_KEY, serviceWorkerRegistration: registration }).catch(() => '');
  return token ? { ok: true, token } : { ok: false, reason: 'noToken' };
}

/** v1 enableNotifications(): the token document, word for word. */
export function savePushToken(uid: string, token: string, now: Date): Promise<void> {
  return setDoc(doc(db, 'users', uid, 'fcmTokens', token), { token, createdAt: now, ua: navigator.userAgent });
}
