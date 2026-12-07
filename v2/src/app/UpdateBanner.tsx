// "Dostępna nowa wersja LifeXP" with "Odśwież" (stage C2): a strip at the top of every
// screen, the gates included. The app stays usable under it; the reload happens only on
// the tap (app/update.ts), and "Później" puts it away until the next start.
import { RefreshCw } from 'lucide-preact';
import { useEffect, useState } from 'preact/hooks';
import { t } from '@/i18n';
import { Button } from '@/ui/components/Button';
import { cssDurationMs } from '@/ui/motion';
import { applyUpdate, updateDismissed, updateReady } from './update';
import './update.css';

export function UpdateBanner() {
  const wanted = updateReady.value && !updateDismissed.value;
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => {
      updateDismissed.value = true;
      setLeaving(false);
    }, cssDurationMs('--duration-exit'));
    return () => clearTimeout(timer);
  }, [leaving]);

  if (!wanted) return null;
  return (
    <div class="update-banner-host">
      <section class={`update-banner${leaving ? ' update-banner--leaving' : ''}`} role="status" aria-label={t('app.newVersion')}>
        <p class="update-banner__text">
          <RefreshCw aria-hidden="true" class="update-banner__icon" />
          {t('app.newVersion')}
        </p>
        <div class="update-banner__actions">
          <Button variant="quiet" onClick={() => setLeaving(true)} disabled={leaving}>
            {t('app.later')}
          </Button>
          <Button variant="primary" onClick={applyUpdate} disabled={leaving}>
            {t('app.reload')}
          </Button>
        </div>
      </section>
    </div>
  );
}
