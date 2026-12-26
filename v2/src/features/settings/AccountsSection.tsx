// Settings → Konta (ac-1): the accounts of this device — switch, add by signing in, lock
// the one in use with a PIN, take one off the list. The menu (app/AccountMenu) switches too
// and sends here what needs a form.
import { Lock, Plus } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Profile } from '@/domain/profile';
import { t } from '@/i18n';
import { PIN_LENGTH } from '@/lib/pin';
import { addAccount, addGoogleAccount, choosePin, removeAccount, switchAccount, type AddResult } from '@/services/accounts';
import { accounts, ACCOUNTS_MAX, accountTask, setPin, type SavedAccount } from '@/stores/accounts';
import { Button } from '@/ui/components/Button';
import { ConfirmDialog } from '@/ui/components/ConfirmDialog';
import { TextField } from '@/ui/components/Fields';
import { Card, Section, Stack } from '@/ui/components/Layout';
import { Sheet } from '@/ui/components/Sheet';
import { useSettingsToast } from './toast';

const FORM_ID = 'add-account';

/** Signing in to another account; the one in use stays signed in and changes only on success. */
function AddSheet({ open, email: first, onClose }: { open: boolean; email: string; onClose: () => void }) {
  const [email, setEmail] = useState(first);
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState<'email' | 'google' | null>(null);
  const [error, setError] = useState<Exclude<AddResult, { ok: true }>['error'] | null>(null);
  const run = async (kind: 'email' | 'google', action: () => Promise<AddResult>) => {
    if (pending) return;
    setPending(kind);
    setError(null);
    // On success another account is in and the page starts afresh, on Today.
    const result = await action();
    if (!result.ok) setError(result.error);
    else onClose();
    setPending(null);
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('accounts.add')}
      footer={
        <div class="stack">
          <Button type="submit" form={FORM_ID} variant="primary" size="lg" block busy={pending === 'email'} disabled={pending !== null}>
            {t('auth.submit')}
          </Button>
          <Button size="lg" block busy={pending === 'google'} disabled={pending !== null} onClick={() => void run('google', addGoogleAccount)}>
            {t('auth.google')}
          </Button>
        </div>
      }
    >
      <form
        id={FORM_ID}
        class="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void run('email', () => addAccount(email, password));
        }}
      >
        <p class="settings-note">{t('accounts.addNote')}</p>
        <TextField label={t('auth.email')} type="email" autoComplete="username" value={email} onInput={setEmail} />
        <TextField label={t('auth.password')} type="password" autoComplete="current-password" value={password} onInput={setPassword} />
        {error && (
          <p class="settings-problem" role="alert">
            {t(error, { max: ACCOUNTS_MAX })}
          </p>
        )}
      </form>
    </Sheet>
  );
}

function PinCard({ account }: { account: SavedAccount }) {
  const { saved } = useSettingsToast();
  const [pin, setPinText] = useState('');
  const [again, setAgain] = useState('');
  const [problem, setProblem] = useState<'accounts.pinWrongLength' | 'accounts.pinMismatch' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const digits = (value: string) => value.replace(/\D/g, '').slice(0, PIN_LENGTH);
  const save = async () => {
    if (pin.length !== PIN_LENGTH) return setProblem('accounts.pinWrongLength');
    if (pin !== again) return setProblem('accounts.pinMismatch');
    await choosePin(account.uid, pin);
    setPinText('');
    setAgain('');
    saved(t('accounts.pinSet'));
  };
  const field = { type: 'password', inputMode: 'numeric', autoComplete: 'off', maxLength: PIN_LENGTH } as const;
  return (
    <Section title={t('accounts.pin')}>
      <Card>
        <form
          class="stack"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <p class="settings-note">{t('accounts.pinNote')}</p>
          <TextField
            {...field}
            label={t(account.pin ? 'accounts.pinNew' : 'accounts.pinChoose')}
            value={pin}
            onInput={(v) => {
              setPinText(digits(v));
              setProblem(null);
            }}
          />
          <TextField
            {...field}
            label={t('accounts.pinAgain')}
            value={again}
            onInput={(v) => {
              setAgain(digits(v));
              setProblem(null);
            }}
            error={problem ? t(problem) : null}
          />
          <div class="settings-defs__head">
            <Button type="submit" variant="primary">
              {t(account.pin ? 'accounts.pinChange' : 'accounts.pinTurnOn')}
            </Button>
            {account.pin && (
              <Button variant="quiet-danger" onClick={() => setConfirming(true)}>
                {t('accounts.pinOff')}
              </Button>
            )}
          </div>
        </form>
      </Card>
      <ConfirmDialog
        open={confirming}
        title={t('accounts.pinOffAsk')}
        confirmLabel={t('accounts.pinOff')}
        danger
        onConfirm={() => {
          setConfirming(false);
          setPin(account.uid, null);
          saved(t('accounts.pinRemoved'));
        }}
        onCancel={() => setConfirming(false)}
      />
    </Section>
  );
}

export function AccountsSection({ uid }: { uid: string; profile: Profile }) {
  const list = accounts.value;
  const mine = list.find((a) => a.uid === uid);
  const { notify, failed } = useSettingsToast();
  const [sheet, setSheet] = useState({ open: false, key: 0, email: '' });
  const [removing, setRemoving] = useState<SavedAccount | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const openSheet = (email = '') => setSheet((s) => ({ open: true, key: s.key + 1, email }));

  // Asked for in the menu.
  const pinCard = useRef<HTMLDivElement>(null);
  const task = accountTask.value;
  useEffect(() => {
    if (!task) return;
    accountTask.value = null;
    if (task.kind === 'add') openSheet();
    else if (task.kind === 'remove') setRemoving(list.find((a) => a.uid === task.uid) ?? null);
    else {
      pinCard.current?.scrollIntoView({ block: 'center' });
      pinCard.current?.querySelector('input')?.focus({ preventScroll: true });
    }
  }, [task]);

  const choose = async (account: SavedAccount) => {
    setBusy(account.uid);
    try {
      // The page starts afresh on Today once the other account is in (stores/session).
      if (await switchAccount(account.uid)) return;
      notify({ message: t('accounts.signInAgain'), tone: 'negative' });
      openSheet(account.email);
    } catch {
      notify({ message: t('accounts.switchFailed'), tone: 'negative' });
    }
    setBusy(null);
  };

  return (
    <>
      <Section title={t('accounts.onDevice')}>
        <Card>
          <Stack gap="sm">
            <ul class="accounts" aria-label={t('accounts.onDevice')}>
              {list.map((account) => (
                <li key={account.uid} class="accounts__row">
                  <span class="accounts__mark" aria-hidden="true">
                    {[...account.name][0]?.toUpperCase()}
                  </span>
                  <span class="accounts__text">
                    <span class="accounts__name user-text clamp-1">{account.name}</span>
                    <span class="settings-note user-text">{account.email}</span>
                    {account.pin && (
                      <span class="accounts__lock">
                        <Lock aria-hidden="true" />
                        {t('accounts.hasPin')}
                      </span>
                    )}
                  </span>
                  {account.uid === uid ? (
                    <span class="settings-note">{t('accounts.inUse')}</span>
                  ) : (
                    <span class="accounts__actions">
                      <Button
                        variant="primary"
                        busy={busy === account.uid}
                        disabled={busy !== null}
                        aria-label={t('accounts.switchTo', { name: account.name, email: account.email })}
                        onClick={() => void choose(account)}
                      >
                        {t('accounts.switchShort')}
                      </Button>
                      <Button variant="quiet-danger" aria-label={t('accounts.removeNamed', { name: account.name })} onClick={() => setRemoving(account)}>
                        {t('accounts.remove')}
                      </Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <Button block onClick={() => openSheet()} disabled={list.length >= ACCOUNTS_MAX}>
              <Plus aria-hidden="true" />
              {t('accounts.add')}
            </Button>
            {list.length >= ACCOUNTS_MAX && <p class="settings-note">{t('accounts.tooMany', { max: ACCOUNTS_MAX })}</p>}
          </Stack>
        </Card>
      </Section>
      {mine && (
        <div ref={pinCard}>
          <PinCard account={mine} />
        </div>
      )}
      {sheet.key > 0 && <AddSheet key={sheet.key} open={sheet.open} email={sheet.email} onClose={() => setSheet((s) => ({ ...s, open: false }))} />}
      <ConfirmDialog
        open={removing !== null}
        title={t('accounts.removeAsk', { name: removing?.name ?? '' })}
        body={t('accounts.removeBody')}
        confirmLabel={t('accounts.remove')}
        danger
        onConfirm={() => {
          if (removing) removeAccount(removing.uid).catch(failed);
          setRemoving(null);
        }}
        onCancel={() => setRemoving(null)}
      />
    </>
  );
}
