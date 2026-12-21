import { appUrl } from '@/lib/app-root';

/** A plain left click: the app navigates. Anything else ("open in new tab"…) stays with the browser. */
export function isPlainClick(e: MouseEvent): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

/** v1, kept as the fallback under /v1/ since the cutover (PLAN.md 9.1, C3). */
export function v1AppUrl(): string {
  return appUrl('v1/app.html');
}
