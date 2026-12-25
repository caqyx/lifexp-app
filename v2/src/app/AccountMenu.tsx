// The foot of the menu (ac-2, the owner's sketch): who is signed in, and behind the arrow
// the accounts of this device, each with its options, and "Dodaj konto". What needs a form
// or a question (adding, a PIN, removing) happens in Settings → Konto.
import { ArrowLeftRight, ChevronDown, EllipsisVertical, KeyRound, Lock, LogOut, Plus, Trash2 } from 'lucide-preact';
import type { LucideIcon } from 'lucide-preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { t } from '@/i18n';
import { accounts, ACCOUNTS_MAX, accountTask, type AccountTask, type SavedAccount } from '@/stores/accounts';
import { cssDurationMs, playLeave, playMoves, topsOf } from '@/ui/motion';

export interface Account {
  uid: string;
  name: string;
  email: string;
}

interface AccountMenuProps {
  account: Account;
  onSelect: (path: string) => void;
  onSignOut: () => void;
  onSwitch: (uid: string) => void;
}

const LIST_ID = 'nav-accounts';
/** What changes place when the list, or an account's options, open: the whole menu may. */
const MOVING = '.nav > *, .nav__account > *, .nav__accounts > *, .nav__accounts li';

export function AccountMenu({ account, onSelect, onSignOut, onSwitch }: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  /** Stays for as long as the list fades out. */
  const [shown, setShown] = useState(false);
  const [optionsOf, setOptionsOf] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);
  const before = useRef<Map<Element, number> | null>(null);

  const nav = () => root.current?.closest('.nav') ?? null;
  /** Everything goes from where it is to its new place instead of jumping there. */
  const rearrange = (change: () => void) => {
    before.current = topsOf(nav(), MOVING);
    change();
  };
  useLayoutEffect(() => {
    if (!before.current) return;
    if (shown) root.current?.scrollIntoView({ block: 'nearest' });
    playMoves(nav(), MOVING, before.current);
    before.current = null;
  }, [shown, optionsOf]);

  const toggle = () => {
    if (!open) {
      setOpen(true);
      rearrange(() => setShown(true));
      return;
    }
    setOpen(false);
    const close = () =>
      rearrange(() => {
        setShown(false);
        setOptionsOf(null);
      });
    if (cssDurationMs('--duration-exit') === 0) close();
    else void playLeave(root.current?.querySelector(`#${LIST_ID}`) ?? null).then(close);
  };
  const inSettings = (task: AccountTask) => {
    accountTask.value = task;
    toggle();
    onSelect('/settings/accounts');
  };

  const list = accounts.value;
  // The one in use first; it may not be on the list yet, in its first moment.
  const mine = list.find((a) => a.uid === account.uid);
  const others = list.filter((a) => a.uid !== account.uid);
  const full = list.length >= ACCOUNTS_MAX;

  const option = (Icon: LucideIcon, label: string, action: () => void, danger = false) => (
    <button type="button" class={`nav__option${danger ? ' nav__option--danger' : ''}`} onClick={action}>
      <Icon aria-hidden="true" />
      {label}
    </button>
  );
  const row = (one: Account & Partial<SavedAccount>) => {
    const inUse = one.uid === account.uid;
    const expanded = optionsOf === one.uid;
    const optionsId = `nav-account-${one.uid}`;
    const who = (
      <>
        <span class="nav__other-mark" aria-hidden="true">
          {[...one.name][0]?.toUpperCase()}
        </span>
        <span class="nav__other-text">
          <span class="user-text clamp-1">{one.name}</span>
          <span class="nav__account-email">{inUse ? t('accounts.inUse') : one.email}</span>
        </span>
        {one.pin && <Lock class="nav__other-lock" aria-hidden="true" />}
      </>
    );
    return (
      <li key={one.uid}>
        <div class="nav__other-row">
          {inUse ? (
            <div class="nav__other" aria-current="true">
              {who}
            </div>
          ) : (
            <button type="button" class="nav__other" aria-label={t('accounts.switchTo', { name: one.name, email: one.email })} onClick={() => onSwitch(one.uid)}>
              {who}
            </button>
          )}
          <button
            type="button"
            class="nav__more"
            aria-label={t('accounts.options', { name: one.name })}
            aria-expanded={expanded}
            aria-controls={expanded ? optionsId : undefined}
            onClick={() => rearrange(() => setOptionsOf(expanded ? null : one.uid))}
          >
            <EllipsisVertical aria-hidden="true" />
          </button>
        </div>
        {expanded && (
          <div class="nav__options" id={optionsId} role="group" aria-label={t('accounts.options', { name: one.name })}>
            {inUse ? (
              <>
                {option(KeyRound, t(one.pin ? 'accounts.pinChange' : 'accounts.pinTurnOn'), () => inSettings({ kind: 'pin' }))}
                {option(LogOut, t('nav.signOut'), onSignOut)}
              </>
            ) : (
              <>
                {option(ArrowLeftRight, t('accounts.switchShort'), () => onSwitch(one.uid))}
                {option(Trash2, t('accounts.removeFromDevice'), () => inSettings({ kind: 'remove', uid: one.uid }), true)}
              </>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <section ref={root} class="nav__account" aria-label={t('nav.account')}>
      <button type="button" class="nav__me" aria-expanded={open} aria-controls={shown ? LIST_ID : undefined} onClick={toggle}>
        <span class="nav__other-text">
          <span class="visually-hidden">{t('accounts.onDevice')}: </span>
          <span class="nav__account-name">{account.name}</span>
          {account.email && <span class="nav__account-email">{account.email}</span>}
        </span>
        <ChevronDown class="nav__me-arrow" aria-hidden="true" />
      </button>
      {shown && (
        <div class="nav__accounts" id={LIST_ID}>
          <ul aria-label={t('accounts.switch')}>
            {row({ ...mine, ...account })}
            {others.map(row)}
          </ul>
          <button type="button" class="nav__other" disabled={full} onClick={() => inSettings({ kind: 'add' })}>
            <span class="nav__other-mark" aria-hidden="true">
              <Plus />
            </span>
            <span class="nav__other-text">
              {t('accounts.add')}
              {full && <span class="nav__accounts-full">{t('accounts.tooMany', { max: ACCOUNTS_MAX })}</span>}
            </span>
          </button>
        </div>
      )}
      <button type="button" class="nav__sign-out" onClick={onSignOut}>
        <LogOut class="nav__icon" aria-hidden="true" />
        {t('nav.signOut')}
      </button>
    </section>
  );
}
