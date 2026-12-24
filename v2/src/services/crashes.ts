// Crash reports of this device (rel-1): kept here first, so a crash while offline or
// signed out is not lost, then sent once somebody is signed in and has not turned the
// reports off (Settings → Dane i prywatność).
import { addCrash, removeCrashes } from '@/data/repos/crashes';
import { crashFrom, describeDevice, EMPTY_CRASH_LOG, withCrash, type CrashKind, type CrashLog, type RawError } from '@/domain/crash';
import { localDayKey } from '@/lib/dates';
import { createSerial } from '@/lib/serial';
import { account } from '@/stores/session';

const KEY = 'lifexp-crashes';

function readLog(): CrashLog {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<CrashLog> | null;
    if (parsed && typeof parsed.day === 'string' && Array.isArray(parsed.seen) && Array.isArray(parsed.queue)) return parsed as CrashLog;
  } catch {
    // Blocked or broken: as if there were none.
  }
  return EMPTY_CRASH_LOG;
}

function writeLog(log: CrashLog): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(log));
  } catch {
    // Private mode: this report is lost, nothing else is.
  }
}

const serial = createSerial();

/** Sends what waits, one after another. With reports turned off it is thrown away instead. */
export function sendWaitingCrashes(): Promise<void> {
  return serial(async () => {
    const profile = account.peek()?.profile;
    if (!profile) return;
    if (!profile.crashReports) {
      writeLog({ ...readLog(), queue: [] });
      return;
    }
    for (let next = readLog().queue[0]; next; next = readLog().queue[0]) {
      if (!navigator.onLine) return;
      await addCrash(next);
      const log = readLog();
      writeLog({ ...log, queue: log.queue.slice(1) });
    }
  }).catch(() => undefined);
}

export function reportCrash(kind: CrashKind, error: RawError, screen: string): Promise<void> {
  const crash = crashFrom(kind, error, {
    screen,
    version: __LIFEXP_CLIENT_VERSION__,
    device: describeDevice(navigator.userAgent, navigator.maxTouchPoints, matchMedia('(display-mode: standalone)').matches),
  });
  const log = crash && withCrash(readLog(), crash, localDayKey(new Date()));
  if (!log) return Promise.resolve();
  writeLog(log);
  return sendWaitingCrashes();
}

/** The admin, done with a bug. */
export const deleteCrashes = (ids: readonly string[]): Promise<void> => removeCrashes(ids);
