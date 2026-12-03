// E-mail confirmation for an e-mail+password account (v1 verify.html): a 6-digit
// code goes to the address when the screen opens, "Potwierdź" checks it, "Wyślij
// ponownie" sends a new one after 30 s. The right code sets the profile flag and the
// live profile opens the next gate. Loaded as its own chunk, like the login.
import { useEffect, useState } from 'preact/hooks';
import { t } from '@/i18n';
import { confirmVerificationCode, resendWait, sendVerificationCode, startVerification, type SendResult } from '@/services/email-verify';
import { Button } from '@/ui/components/Button';
import { TextField } from '@/ui/components/Fields';
import './auth.css';

interface VerifyPageProps {
  uid: string;
  email: string;
  name: string;
  onSignOut: () => void;
}

type Message =
  | { tone: 'info'; key: 'auth.verify.sending' | 'auth.verify.sent' }
  | { tone: 'error'; key: 'auth.verify.sendFailed' | 'auth.verify.errors.format' | 'auth.verify.errors.expired' | 'auth.verify.errors.locked' | 'auth.verify.errors.saveFailed' }
  | { tone: 'error'; key: 'auth.verify.errors.wrong'; count: number };

const afterSend = (result: SendResult): Message =>
  result === 'sent' ? { tone: 'info', key: 'auth.verify.sent' } : { tone: 'error', key: 'auth.verify.sendFailed' };

/** Seconds until "Wyślij ponownie" works, ticking down once a second. */
function useResendWait(uid: string, sentAt: number): number {
  const [wait, setWait] = useState(() => resendWait(uid));
  useEffect(() => {
    setWait(resendWait(uid));
    const timer = setInterval(() => {
      const left = resendWait(uid);
      setWait(left);
      if (left === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [uid, sentAt]);
  return wait;
}

export default function VerifyPage({ uid, email, name, onSignOut }: VerifyPageProps) {
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<Message | null>(null);
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  /** Bumped on every send, so the countdown restarts. */
  const [sentAt, setSentAt] = useState(0);
  const wait = useResendWait(uid, sentAt);

  // v1 sends the code as soon as the page opens.
  useEffect(() => {
    const started = startVerification(uid, email, name);
    if (!started) {
      setMessage({ tone: 'info', key: 'auth.verify.sent' });
      return;
    }
    setSending(true);
    setMessage({ tone: 'info', key: 'auth.verify.sending' });
    setSentAt(Date.now());
    let live = true;
    void started.then((result) => {
      if (!live) return;
      setSending(false);
      setMessage(afterSend(result));
    });
    return () => {
      live = false;
    };
  }, [uid]);

  const resend = async () => {
    setSending(true);
    setMessage({ tone: 'info', key: 'auth.verify.sending' });
    const sending = sendVerificationCode(uid, email, name);
    setSentAt(Date.now());
    const result = await sending;
    setSending(false);
    setMessage(afterSend(result));
  };

  const confirm = () => {
    if (saving) return;
    const result = confirmVerificationCode(uid, code);
    switch (result.check.kind) {
      case 'ok':
        setSaving(true);
        setMessage(null);
        // The live profile replaces this screen; only a rejected write is left to report.
        if ('saved' in result)
          result.saved.catch(() => {
            setSaving(false);
            setMessage({ tone: 'error', key: 'auth.verify.errors.saveFailed' });
          });
        return;
      case 'wrong':
        setMessage({ tone: 'error', key: 'auth.verify.errors.wrong', count: result.check.attemptsLeft });
        return;
      default:
        setMessage({ tone: 'error', key: `auth.verify.errors.${result.check.kind}` });
    }
  };

  return (
    <main class="auth">
      <div class="auth__panel">
        <p class="auth__wordmark">{t('app.name')}</p>
        <h1 class="auth__title">{t('auth.verify.title')}</h1>
        <p class="auth__intro">
          {t('auth.verify.body')} <strong class="user-text">{email}</strong>
        </p>

        <form
          class="auth__form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            confirm();
          }}
        >
          <TextField
            label={t('auth.verify.code')}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onInput={(value) => setCode(value.replace(/\D/g, ''))}
          />
          {message && (
            <p
              class={message.tone === 'error' ? 'auth__error' : 'auth__note'}
              role={message.tone === 'error' ? 'alert' : 'status'}
            >
              {message.key === 'auth.verify.errors.wrong' ? t(message.key, { count: message.count }) : t(message.key)}
            </p>
          )}
          <Button type="submit" variant="primary" size="lg" block busy={saving}>
            {t('auth.verify.submit')}
          </Button>
        </form>

        <div class="auth__actions">
          <Button size="lg" block busy={sending} disabled={wait > 0} onClick={() => void resend()}>
            {wait > 0 ? t('auth.verify.resendIn', { seconds: wait }) : t('auth.verify.resend')}
          </Button>
          <Button variant="quiet" size="lg" block onClick={onSignOut}>
            {t('nav.signOut')}
          </Button>
        </div>
      </div>
    </main>
  );
}
