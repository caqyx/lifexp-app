// Logging out ends the session in v1 too: both share one Firebase Auth session. The other
// accounts of this device stay signed in (services/accounts). Services are imported on
// demand, so Firebase stays out of the first-paint bundle.
import { t } from '@/i18n';
import { clearChatHistory } from '@/offline/chatHistory';
import { session } from '@/stores/session';
import { showToast } from '@/ui/toast';

const failed = (key: 'auth.errors.signOutFailed' | 'accounts.switchFailed') => () => showToast({ message: t(key), tone: 'negative' });

export function signOut(): void {
  const current = session.peek();
  const uid = current.status === 'signedIn' ? current.user.uid : null;
  // The Ex-us conversation stays on this device only while someone is signed in (PLAN.md 6.10).
  clearChatHistory()
    .then(() => import('@/services/accounts'))
    .then((accounts) => (uid ? accounts.leaveAccount(uid) : undefined))
    .catch(failed('auth.errors.signOutFailed'));
}

/** One tap in the menu: the other account opens on Today, or says it has to sign in again. */
export function switchTo(uid: string): void {
  // Once the other account is in, the page starts afresh on Today (stores/session).
  import('@/services/accounts')
    .then((accounts) => accounts.switchAccount(uid))
    .then((switched) => {
      if (switched) return;
      showToast({ message: t('accounts.signInAgain'), tone: 'negative' });
      location.hash = '#/settings/accounts';
    })
    .catch(failed('accounts.switchFailed'));
}
