// Push reminders (docs/v2/PLAN.md 9.1, row 6-7). The rules themselves are the v2
// domain's (functions/src/v2/domain/reminders.ts, a generated copy).

/** Every hour on the hour, Warsaw clock: v1's notifHours are Warsaw hours. */
export const SCHEDULE = '0 * * * *';
export const TIME_ZONE = 'Europe/Warsaw';
export const REGION = 'europe-west1';
export const MEMORY = '256MiB' as const;
export const TIMEOUT_SECONDS = 300;
export const CONCURRENCY = 5;

/**
 * Where a tap on the notification leads: v2's Today at the site root (since the
 * cutover, PLAN.md 9.1 C3). The old address (app.html) still works: it redirects here.
 */
export const APP_URL = 'https://caqyx.github.io/lifexp-app/#/today';

/** pushLog/{uid}_{Warsaw day}: what went out that day (server-only, firestore.rules). */
export const PUSH_LOG = 'pushLog';
/** sendMyPushNow: test pushes per account per Warsaw day. */
export const MANUAL_DAILY_LIMIT = 3;
