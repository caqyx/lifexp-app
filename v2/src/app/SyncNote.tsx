// "Aktualizuję…" in the top bar (owner's decision 2026-12-21): the screen shows this
// device's copy of the data until the server answers. Only when that takes a moment, so a
// good connection never flashes it; offline has its own banner (AppShell).
import { RefreshCw } from 'lucide-preact';
import { useEffect, useState } from 'preact/hooks';
import { t } from '@/i18n';
import { syncing } from '@/stores/session';

const SHOW_AFTER_MS = 600;

export function SyncNote({ offline }: { offline: boolean }) {
  const waiting = syncing.value && !offline;
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!waiting) return setLate(false);
    const timer = setTimeout(() => setLate(true), SHOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  return (
    // A quiet live region, not role="status": it is always there, mostly empty, and screens have their own.
    <p class="topbar__sync" aria-live="polite" data-shown={waiting && late}>
      {waiting && late && (
        <>
          <RefreshCw aria-hidden="true" class="topbar__sync-icon" />
          {t('app.syncing')}
        </>
      )}
    </p>
  );
}
