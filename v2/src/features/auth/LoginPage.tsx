// Login and sign-up (v1 index.html): e-mail+password and Google, into the same
// accounts as v1. Signing up writes the profile v1 writes; the e-mail code and the
// first-run questions follow as gates (app/gates.ts). Loaded as its own chunk: only
// signed-out visitors need it.
import { useState } from 'preact/hooks';
import { language, languageChoice, LANGUAGES, setLanguage, t, type Language } from '@/i18n';
import { SIGNUP_LIMITS } from '@/domain/signup';
import type { AuthErrorKey } from '@/services/auth-errors';
import { login, loginWithGoogle, register, requestPasswordReset, type AuthResult } from '@/services/auth';
import { switchAccount } from '@/services/accounts';
import { accounts, type SavedAccount } from '@/stores/accounts';
import { Button } from '@/ui/components/Button';
import { SegmentedControl, TextField } from '@/ui/components/Fields';
import { SavedAccounts } from './SavedAccounts';
import './auth.css';

type Pending = 'email' | 'google' | 'reset' | 'saved' | null;
export type AuthMode = 'login' | 'signup';

interface LoginPageProps {
  /** Which form: `#/signup` is the sign-up one, any other address the login. */
  mode: AuthMode;
  /** The other form's link: the app moves to its address. */
  onModeChange: (mode: AuthMode) => void;
}

const LANGUAGE_NAMES: Record<Language, string> = { pl: 'Polski', en: 'English' };

export default function LoginPage({ mode, onModeChange }: LoginPageProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [parentEmail, setParentEmail] = useState('');
  const [error, setError] = useState<AuthErrorKey | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  /** The address a reset link went to (shown until the next attempt). */
  const [resetSentTo, setResetSentTo] = useState<string | null>(null);
  const signup = mode === 'signup';

  const run = async (kind: Exclude<Pending, null>, action: () => Promise<AuthResult>) => {
    setPending(kind);
    setError(null);
    setResetSentTo(null);
    const result = await action();
    // On success the session changes and the app replaces this screen.
    if (!result.ok) {
      setError(result.error);
      setPending(null);
    }
  };

  /** "Nie pamiętam hasła": a link to the address in the field; the screen stays. */
  const reset = async () => {
    const address = email.trim();
    setPending('reset');
    setError(null);
    setResetSentTo(null);
    const result = await requestPasswordReset(address, language.value);
    setPending(null);
    if (result.ok) setResetSentTo(address);
    else setError(result.error);
  };

  /** An account of this device, without its password while its session is kept (ac-1). */
  const goOnAs = async (account: SavedAccount) => {
    setPending('saved');
    setError(null);
    const switched = await switchAccount(account.uid).catch(() => false);
    if (switched) return;
    setPending(null);
    setEmail(account.email);
    setError('auth.errors.sessionEnded');
  };

  const switchMode = (next: AuthMode) => {
    onModeChange(next);
    setError(null);
    setResetSentTo(null);
  };

  const submit = () => {
    if (pending) return;
    if (signup) void run('email', () => register({ name, email, password, parentEmail }, language.value));
    else void run('email', () => login(email, password));
  };

  return (
    <main class="auth">
      <div class="auth__panel">
        <p class="auth__wordmark">{t('app.name')}</p>
        <h1 class="auth__title">{t(signup ? 'auth.signup.title' : 'auth.title')}</h1>
        <p class="auth__intro">{t(signup ? 'auth.signup.intro' : 'auth.intro')}</p>

        {!signup && <SavedAccounts list={accounts.value} disabled={pending !== null} onChoose={(account) => void goOnAs(account)} />}

        <form
          class="auth__form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {signup && (
            <TextField label={t('auth.signup.name')} autoComplete="given-name" maxLength={SIGNUP_LIMITS.name} value={name} onInput={setName} />
          )}
          <TextField
            label={t('auth.email')}
            type="email"
            autoComplete="email"
            maxLength={SIGNUP_LIMITS.email}
            value={email}
            onInput={setEmail}
          />
          <TextField
            label={t('auth.password')}
            type="password"
            autoComplete={signup ? 'new-password' : 'current-password'}
            maxLength={SIGNUP_LIMITS.password}
            hint={signup ? t('auth.signup.passwordHint') : undefined}
            value={password}
            onInput={setPassword}
          />
          {signup ? (
            <>
              <TextField
                label={t('auth.signup.parentEmail')}
                type="email"
                autoComplete="off"
                maxLength={SIGNUP_LIMITS.email}
                hint={t('auth.signup.parentHint')}
                value={parentEmail}
                onInput={setParentEmail}
              />
              <SegmentedControl
                label={t('auth.signup.language')}
                value={languageChoice.value}
                options={LANGUAGES.map((lng) => ({ value: lng, label: LANGUAGE_NAMES[lng] }))}
                onChange={(lng) => void setLanguage(lng)}
              />
            </>
          ) : (
            <button
              type="button"
              class="auth__forgot"
              aria-busy={pending === 'reset' || undefined}
              disabled={pending !== null}
              onClick={() => void reset()}
            >
              {t('auth.forgot')}
            </button>
          )}
          {error && (
            <p class="auth__error" role="alert">
              {t(error)}
            </p>
          )}
          {resetSentTo && (
            <p class="auth__note" role="status">
              {t('auth.resetSent', { email: resetSentTo })}
            </p>
          )}
          <Button type="submit" variant="primary" size="lg" block busy={pending === 'email'} disabled={pending !== null}>
            {t(signup ? 'auth.signup.submit' : 'auth.submit')}
          </Button>
        </form>

        <p class="auth__or">{t('auth.or')}</p>
        <Button
          size="lg"
          block
          busy={pending === 'google'}
          disabled={pending !== null}
          onClick={() => void run('google', () => loginWithGoogle(language.value))}
        >
          {t('auth.google')}
        </Button>

        <p class="auth__footer">
          {t(signup ? 'auth.haveAccount' : 'auth.noAccount')}{' '}
          <button
            type="button"
            class="auth__switch"
            disabled={pending !== null}
            onClick={() => switchMode(signup ? 'login' : 'signup')}
          >
            {t(signup ? 'auth.toLogin' : 'auth.register')}
          </button>
        </p>
      </div>
    </main>
  );
}
