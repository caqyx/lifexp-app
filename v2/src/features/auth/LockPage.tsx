// The PIN of the account in use (ac-1): asked when it is switched to and when the app is
// opened. Wrong tries slow down (lib/pin). Forgotten: signing in again takes the PIN off.
// Another account of the device, or logging out, is always a way past this screen.
import { useEffect, useState } from 'preact/hooks';
import { t } from '@/i18n';
import { PIN_LENGTH } from '@/lib/pin';
import { signInPastPin, tryPin, type AddResult } from '@/services/accounts';
import { accounts } from '@/stores/accounts';
import { Button } from '@/ui/components/Button';
import { TextField } from '@/ui/components/Fields';
import { SavedAccounts } from './SavedAccounts';
import './auth.css';

interface LockPageProps {
  uid: string;
  email: string;
  onSignOut: () => void;
  onSwitch: (uid: string) => void;
}

/** Seconds left of the wait after too many wrong PINs; 0 = go ahead. */
function useWait(until: number): number {
  const left = () => Math.max(0, Math.ceil((until - Date.now()) / 1000));
  const [seconds, setSeconds] = useState(left);
  useEffect(() => {
    setSeconds(left());
    if (until <= Date.now()) return;
    const timer = setInterval(() => setSeconds(left()), 1000);
    return () => clearInterval(timer);
  }, [until]);
  return seconds;
}

export default function LockPage({ uid, email, onSignOut, onSwitch }: LockPageProps) {
  const account = accounts.value.find((a) => a.uid === uid);
  const [pin, setPin] = useState('');
  const [wrong, setWrong] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Exclude<AddResult, { ok: true }>['error'] | null>(null);
  const wait = useWait(account?.waitUntil ?? 0);

  const check = async (value: string) => {
    setBusy(true);
    // On success the lock is off and the app takes this screen's place.
    const result = await tryPin(uid, value);
    setBusy(false);
    if (result.ok) return;
    setPin('');
    setWrong(true);
  };
  const signIn = async (credentials: Parameters<typeof signInPastPin>[1]) => {
    setBusy(true);
    setError(null);
    const result = await signInPastPin(uid, credentials);
    setBusy(false);
    if (!result.ok) setError(result.error);
  };

  return (
    <main class="auth">
      <div class="auth__panel">
        <p class="auth__wordmark">{t('app.name')}</p>
        <h1 class="auth__title">{t('accounts.hello', { name: account?.name ?? '' })}</h1>
        <p class="auth__intro">{t(forgot ? 'accounts.forgotNote' : 'accounts.enterPin')}</p>
        {forgot ? (
          <form
            key="password"
            class="auth__form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void signIn({ email, password });
            }}
          >
            {/* For password managers: whose password it is. */}
            <input class="visually-hidden" type="email" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" />
            <TextField label={t('auth.password')} type="password" autoComplete="current-password" hint={email} value={password} onInput={setPassword} />
            {error && (
              <p class="auth__error" role="alert">
                {t(error)}
              </p>
            )}
            <Button type="submit" variant="primary" size="lg" block busy={busy} disabled={busy || !password}>
              {t('auth.submit')}
            </Button>
            <Button size="lg" block disabled={busy} onClick={() => void signIn('google')}>
              {t('auth.google')}
            </Button>
            <Button variant="quiet" onClick={() => setForgot(false)}>
              {t('accounts.backToPin')}
            </Button>
          </form>
        ) : (
          <form
            key="pin"
            class="auth__form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (pin.length === PIN_LENGTH) void check(pin);
            }}
          >
            <TextField
              label={t('accounts.pin')}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={PIN_LENGTH}
              value={pin}
              disabled={busy || wait > 0}
              onInput={(value) => {
                const digits = value.replace(/\D/g, '').slice(0, PIN_LENGTH);
                setPin(digits);
                setWrong(false);
                // The last digit is the answer; no button to look for.
                if (digits.length === PIN_LENGTH) void check(digits);
              }}
              error={wait > 0 ? t('accounts.pinWait', { seconds: wait }) : wrong ? t('accounts.pinWrong') : null}
            />
            <Button variant="quiet" onClick={() => setForgot(true)}>
              {t('accounts.forgot')}
            </Button>
          </form>
        )}
        <SavedAccounts list={accounts.value.filter((a) => a.uid !== uid)} disabled={busy} onChoose={(a) => onSwitch(a.uid)} />
        <p class="auth__footer">
          <button type="button" class="auth__switch" onClick={onSignOut}>
            {t('nav.signOut')}
          </button>
        </p>
      </div>
    </main>
  );
}
