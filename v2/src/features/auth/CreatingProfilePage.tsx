// A signed-in account without users/{uid} (a sign-up a moment ago, or a first Google
// sign-in whose write did not get through): the profile is created here from the
// account, as v1 core.js loadProfile does, and the live profile moves on to the next
// gate. Loaded as its own chunk.
import { useEffect, useState } from 'preact/hooks';
import type { SessionUser } from '@/domain/profile';
import { language, t } from '@/i18n';
import { ensureProfile } from '@/services/auth';
import { Button } from '@/ui/components/Button';
import './auth.css';

interface CreatingProfilePageProps {
  user: SessionUser;
  onSignOut: () => void;
}

export default function CreatingProfilePage({ user, onSignOut }: CreatingProfilePageProps) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setFailed(false);
    ensureProfile(user, language.peek()).catch(() => {
      if (live) setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [user.uid, attempt]);

  return (
    <main class="auth">
      <div class="auth__panel">
        <p class="auth__wordmark">{t('app.name')}</p>
        <h1 class="auth__title">{t('auth.finishSetup.title')}</h1>
        {failed ? (
          <>
            <p class="auth__error" role="alert">
              {t('auth.finishSetup.failed')}
            </p>
            <div class="auth__actions">
              <Button variant="primary" size="lg" block onClick={() => setAttempt(attempt + 1)}>
                {t('auth.finishSetup.retry')}
              </Button>
              <Button variant="quiet" size="lg" block onClick={onSignOut}>
                {t('nav.signOut')}
              </Button>
            </div>
          </>
        ) : (
          <p class="auth__intro" role="status">
            {t('auth.finishSetup.body')}
          </p>
        )}
      </div>
    </main>
  );
}
