// The accounts of this device to go on as (ac-1): on the login page after logging out, and
// under the PIN of a locked account.
import { Lock } from 'lucide-preact';
import { t } from '@/i18n';
import type { SavedAccount } from '@/stores/accounts';

export function SavedAccounts({ list, disabled, onChoose }: { list: readonly SavedAccount[]; disabled: boolean; onChoose: (account: SavedAccount) => void }) {
  if (list.length === 0) return null;
  return (
    <section class="auth-accounts" aria-label={t('accounts.onDevice')}>
      <h2 class="auth-accounts__title">{t('accounts.onDevice')}</h2>
      <ul>
        {list.map((account) => (
          <li key={account.uid}>
            <button
              type="button"
              class="auth-accounts__item"
              disabled={disabled}
              aria-label={t('accounts.switchTo', { name: account.name, email: account.email })}
              onClick={() => onChoose(account)}
            >
              <span class="auth-accounts__mark" aria-hidden="true">
                {[...account.name][0]?.toUpperCase()}
              </span>
              <span class="auth-accounts__text">
                <span class="user-text clamp-1">{account.name}</span>
                <span class="auth-accounts__email user-text">{account.email}</span>
              </span>
              {account.pin && <Lock aria-hidden="true" />}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
