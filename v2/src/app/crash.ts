// Errors nobody handled (rel-1). Only the ears are here, in the start; what a report
// holds and where it goes loads when there is something to report (services/crashes).
import type { CrashKind, RawError } from '@/domain/crash';
import { afterFirstScreen } from './pwa';
import { resolveRoute } from './registry';
import { currentPath } from './router';

const rawError = (error: unknown): RawError => (typeof error === 'object' && error !== null ? (error as RawError) : { message: String(error) });

export function report(kind: CrashKind, error: unknown): void {
  const screen = resolveRoute(currentPath.peek())?.pattern ?? '?';
  void import('@/services/crashes').then((crashes) => crashes.reportCrash(kind, rawError(error), screen)).catch(() => undefined);
}

export function watchErrors(): void {
  addEventListener('error', (e) => {
    // An image or a script that did not load has no error here and no bug behind it.
    if (e.error) report('background', e.error);
  });
  addEventListener('unhandledrejection', (e) => report('background', e.reason));
  // What waited for the network or a sign-in.
  afterFirstScreen(() => {
    void import('@/services/crashes').then((crashes) => crashes.sendWaitingCrashes()).catch(() => undefined);
  });
}
