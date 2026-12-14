// Push reminders' settings (v1 settings.js notifHours; PLAN.md 9.1, 4g-2 → C3): the
// hours the person wants a reminder at, Warsaw clock, as the Cloud Function reads them
// (domain/reminders.ts). v1's choices and limits.

/** v1's select: 6:00 to 23:00. */
export const NOTIF_HOUR_CHOICES: readonly number[] = Array.from({ length: 18 }, (_, i) => i + 6);
/** v1: at most three hours. */
export const NOTIF_HOURS_MAX = 3;

export type NotifHourProblem = 'already' | 'max' | 'invalid';

/** v1 addNotifHour(): the hours after adding `hour`, or why not. Stored in the order added, like v1. */
export function addNotifHour(hours: readonly number[], hour: number): { hours: number[] } | { problem: NotifHourProblem } {
  if (!NOTIF_HOUR_CHOICES.includes(hour)) return { problem: 'invalid' };
  if (hours.includes(hour)) return { problem: 'already' };
  if (hours.length >= NOTIF_HOURS_MAX) return { problem: 'max' };
  return { hours: [...hours, hour] };
}

/** v1 removeNotifHour(). */
export function removeNotifHour(hours: readonly number[], hour: number): number[] {
  return hours.filter((h) => h !== hour);
}

/** For display: earliest first (v1 sorts the chips the same way). */
export function sortedHours(hours: readonly number[]): number[] {
  return [...hours].sort((a, b) => a - b);
}

/** users/{uid}.notifHours as v1 writes it: whole hours 0–23; anything else is ignored. */
export function notifHoursFromData(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value.filter((h): h is number => Number.isInteger(h) && h >= 0 && h <= 23);
}
