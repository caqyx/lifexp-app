// Reports of crashes (rel-1, owner 2026-12-24): what is sent when a screen breaks or an
// error reaches nobody. Anonymous on purpose: no account id, name or e-mail, and texts
// a person may have typed are cut out of the message (scrub).

export type CrashKind = 'screen' | 'background';

export interface CrashReport {
  /** 'screen': the person saw the crash screen; 'background': the app went on. */
  kind: CrashKind;
  message: string;
  /** The frames only, one per line, with file names instead of addresses. */
  stack: string;
  /** The route's pattern ("/reader/:id"), never the address itself. */
  screen: string;
  version: string;
  /** "iPhone · Safari 17 · app" (describeDevice). */
  device: string;
}

/** Firestore rules hold the same limits (crashReports). */
export const CRASH_MESSAGE_MAX = 300;
export const CRASH_STACK_MAX = 3000;
/** Per device and day; the same crash of one version goes once a day. */
export const CRASHES_PER_DAY = 5;

/** Not bugs: the network, a deploy that replaced the files (app/pwa.ts), an aborted request, browser noise. */
const NOISE =
  /dynamically imported module|importing a module script|unable to preload css|resizeobserver loop|^script error|load failed|failed to fetch|networkerror|network request failed|client is offline|the operation was aborted|aborterror/i;
const NOISE_CODES = new Set(['unavailable', 'cancelled', 'deadline-exceeded', 'auth/network-request-failed']);

export interface RawError {
  name?: unknown;
  message?: unknown;
  stack?: unknown;
  code?: unknown;
}

export function isNoise(error: RawError): boolean {
  if (typeof error.code === 'string' && NOISE_CODES.has(error.code)) return true;
  return NOISE.test(`${String(error.name ?? '')}: ${String(error.message ?? '')}`) || NOISE.test(String(error.message ?? ''));
}

/** Takes out addresses, e-mails, ids and quoted texts that are more than an identifier. */
export function scrub(text: string): string {
  const json = /json/i.test(text);
  return text
    .replace(/[^\s@"'()<>]+@[^\s@"'()<>]+\.[a-z]{2,}/gi, '<email>')
    .replace(/\b(?:https?|blob|file):\/\/[^\s)"']+/gi, (url) => url.split(/[?#]/)[0]!.split('/').pop() || '<url>')
    .replace(/"([^"]*)"|'([^']*)'|`([^`]*)`|„([^”]*)”/g, (quoted, ...groups: unknown[]) => {
      const inner = groups.slice(0, 4).find((g): g is string => typeof g === 'string') ?? '';
      return !json && /^[\w$.-]{1,40}$/.test(inner) ? quoted : `${quoted[0]}…${quoted[quoted.length - 1]}`;
    })
    .replace(/\b[A-Za-z0-9_-]{20,}\b/g, (word) => (/\d/.test(word) ? '<id>' : word));
}

/** Chrome's "at f (https://…/index-abc.js:1:2)" and Safari's "f@https://…/index-abc.js:1:2", each with the file name only. */
function frames(stack: string): string {
  return stack
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^at\s/.test(line) || /@.*:\d+:\d+$/.test(line))
    .map((line) => line.replace(/(?:https?|blob|file):\/\/[^\s)]*\/([^/\s)]*)/g, (_, file: string) => file.replace(/\?[^:]*/, '')))
    .join('\n')
    .slice(0, CRASH_STACK_MAX);
}

export function crashFrom(kind: CrashKind, error: RawError, context: Pick<CrashReport, 'screen' | 'version' | 'device'>): CrashReport | null {
  // A crash screen is always worth knowing about; noise is noise only in the background.
  if (kind === 'background' && isNoise(error)) return null;
  const name = typeof error.name === 'string' && error.name ? error.name : 'Error';
  const code = typeof error.code === 'string' ? ` [${error.code}]` : '';
  const message = scrub(`${name}${code}: ${String(error.message ?? '')}`).slice(0, CRASH_MESSAGE_MAX);
  return { kind, message, stack: typeof error.stack === 'string' ? frames(error.stack) : '', ...context };
}

/** The same bug of the same version. */
export const crashKey = (c: CrashReport): string => `${c.version}|${c.message}|${c.stack.split('\n')[0] ?? ''}`;

function browserOf(ua: string): string {
  const found: [RegExp, string][] = [
    [/Edg(?:A|iOS)?\/(\d+)/, 'Edge'],
    [/SamsungBrowser\/(\d+)/, 'Samsung Internet'],
    [/OPR\/(\d+)/, 'Opera'],
    [/(?:Firefox|FxiOS)\/(\d+)/, 'Firefox'],
    [/(?:Chrome|CriOS)\/(\d+)/, 'Chrome'],
    [/Version\/(\d+).*Safari/, 'Safari'],
  ];
  for (const [pattern, name] of found) {
    const match = pattern.exec(ua);
    if (match) return `${name} ${match[1]}`;
  }
  return 'WebView';
}

function systemOf(ua: string, touchPoints: number): string {
  if (/iPhone/.test(ua)) return 'iPhone';
  // An iPad says it is a Mac.
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'Windows';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/CrOS/.test(ua)) return 'ChromeOS';
  return /Linux/.test(ua) ? 'Linux' : '?';
}

/** The kind of device, never a model or anything that tells one from another. */
export function describeDevice(ua: string, touchPoints: number, installed: boolean): string {
  return [systemOf(ua, touchPoints), browserOf(ua), ...(installed ? ['app'] : [])].join(' · ');
}

/** What waits on this device, and what it has already taken in today. */
export interface CrashLog {
  day: string;
  seen: string[];
  queue: CrashReport[];
}

export const EMPTY_CRASH_LOG: CrashLog = { day: '', seen: [], queue: [] };

/** The log with the crash in its queue, or null when it is a repeat or over the day's limit. */
export function withCrash(log: CrashLog, crash: CrashReport, today: string): CrashLog | null {
  const seen = log.day === today ? log.seen : [];
  const key = crashKey(crash);
  if (seen.includes(key) || seen.length >= CRASHES_PER_DAY) return null;
  return { day: today, seen: [...seen, key], queue: [...log.queue, crash].slice(-CRASHES_PER_DAY) };
}

export interface StoredCrash extends CrashReport {
  id: string;
  at: Date | null;
}

export interface CrashGroup {
  key: string;
  /** Newest first. */
  crashes: StoredCrash[];
}

/** One group per bug, the one seen last first. `crashes` come newest first. */
export function groupCrashes(crashes: readonly StoredCrash[]): CrashGroup[] {
  const groups = new Map<string, StoredCrash[]>();
  for (const crash of crashes) {
    const key = crashKey(crash);
    const group = groups.get(key);
    if (group) group.push(crash);
    else groups.set(key, [crash]);
  }
  return [...groups].map(([key, list]) => ({ key, crashes: list }));
}
