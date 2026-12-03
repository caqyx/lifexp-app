// The failure screen before the app: what went wrong and one way forward.
import { t } from '@/i18n';
import { Button } from '@/ui/components/Button';
import './auth.css';

interface GatePageProps {
  /** Absent when nobody is signed in. */
  onSignOut?: () => void;
}

export function GatePage({ onSignOut }: GatePageProps) {
  return (
    <main class="auth">
      <div class="auth__panel">
        <p class="auth__wordmark">{t('app.name')}</p>
        <h1 class="auth__title">{t('auth.failed.title')}</h1>
        <p class="auth__intro">{t('auth.failed.body')}</p>
        <div class="auth__actions">
          <Button variant="primary" size="lg" block onClick={() => location.reload()}>
            {t('auth.failed.retry')}
          </Button>
          {onSignOut && (
            <Button variant="quiet" size="lg" block onClick={onSignOut}>
              {t('nav.signOut')}
            </Button>
          )}
        </div>
      </div>
    </main>
  );
}
