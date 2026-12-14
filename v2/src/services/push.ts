// Push notifications and their hours (v1 settings.js; PLAN.md 9.1 C3). The permission
// is asked only on the person's tap; the token and the hours are written as v1 writes them.
import { setNotifHours } from '@/data/repos/profile';
import { addNotifHour, removeNotifHour, type NotifHourProblem } from '@/domain/push';

export type PushState = 'unsupported' | 'blocked' | 'off' | 'allowed';

/** What the browser says about notifications on this device. */
export function pushState(): PushState {
  if (typeof Notification === 'undefined' || !('serviceWorker' in navigator)) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' ? 'allowed' : 'off';
}

export type EnableResult = { ok: true } | { ok: false; reason: 'unsupported' | 'denied' | 'noWorker' | 'noToken' | 'saveFailed' };

/** v1 enableNotifications(): permission, this device's token, then fcmTokens/{token}. */
export async function enablePush(uid: string, now = new Date()): Promise<EnableResult> {
  if (pushState() === 'unsupported') return { ok: false, reason: 'unsupported' };
  const permission = await Notification.requestPermission().catch(() => 'denied' as const);
  if (permission !== 'granted') return { ok: false, reason: 'denied' };
  const { pushToken, savePushToken } = await import('@/data/messaging');
  const token = await pushToken().catch(() => ({ ok: false as const, reason: 'noToken' as const }));
  if (!token.ok) return token;
  try {
    await savePushToken(uid, token.token, now);
  } catch {
    return { ok: false, reason: 'saveFailed' };
  }
  return { ok: true };
}

export type HoursResult = { ok: true; saved: Promise<void> } | { ok: false; problem: NotifHourProblem };

/** v1 addNotifHour(): written at once (queued offline), the screen goes on. */
export function addReminderHour(uid: string, hours: readonly number[], hour: number): HoursResult {
  const next = addNotifHour(hours, hour);
  if ('problem' in next) return { ok: false, problem: next.problem };
  return { ok: true, saved: setNotifHours(uid, next.hours) };
}

/** v1 removeNotifHour(). */
export function removeReminderHour(uid: string, hours: readonly number[], hour: number): Promise<void> {
  return setNotifHours(uid, removeNotifHour(hours, hour));
}
