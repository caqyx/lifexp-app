// Menu content (docs/v2/PLAN.md 7.4), generated from the registry: modules in
// labelled sections (registry NAV_SECTIONS), each module's icon next to its name (D9). Right-hand metadata ("2 po terminie") arrives with
// the modules' data (stage 2+).
import { Lock, LogOut, Sparkles, Undo2, Users } from 'lucide-preact';
import { isModuleOn, type ModuleChoice } from '@/domain/modules';
import { t } from '@/i18n';
import { accounts } from '@/stores/accounts';
import { isParent } from '@/stores/parent';
import { isPlainClick, v1AppUrl } from './links';
import { featureHref, featurePath, navSections, type FeatureDef, type ModuleId } from './registry';

export interface Account {
  uid: string;
  name: string;
  email: string;
}

interface NavMenuProps {
  activeId: ModuleId;
  onSelect: (path: string) => void;
  account: Account;
  /** What the person turned off is not listed. */
  modules: ModuleChoice;
  onSignOut: () => void;
  onSwitch: (uid: string) => void;
}

export function NavMenu({ activeId, onSelect, account, modules, onSignOut, onSwitch }: NavMenuProps) {
  // "Rodzic" only for a parent (stores/parent: some child entered this e-mail).
  const parent = isParent(account.email);
  const others = accounts.value.filter((a) => a.uid !== account.uid);
  const item = (feature: FeatureDef) => {
    const Icon = feature.icon;
    return (
      <li key={feature.id}>
        <a
          class="nav__link"
          href={featureHref(feature)}
          aria-current={feature.id === activeId ? 'page' : undefined}
          onClick={(e) => {
            if (!isPlainClick(e)) return;
            e.preventDefault();
            onSelect(featurePath(feature));
          }}
        >
          <Icon class="nav__icon" aria-hidden="true" />
          <span class="nav__label">{t(feature.labelKey)}</span>
        </a>
      </li>
    );
  };

  return (
    <div class="nav ui-stagger">
      <p class="nav__wordmark">
        {t('app.name')}
      </p>
      {isModuleOn('aichat', modules) && (
        <button
          type="button"
          class="nav__exus"
          aria-current={activeId === 'exus' ? 'page' : undefined}
          onClick={() => onSelect('/exus')}
        >
          <Sparkles class="nav__icon" aria-hidden="true" />
          {t('nav.askExus')}
        </button>
      )}
      {navSections(modules, parent).map((group) => {
        const headingId = `nav-section-${group.section}`;
        return (
          <div key={group.section} class="nav__section" data-section={group.section}>
            <h2 class="nav__heading" id={headingId}>
              {t(group.labelKey)}
            </h2>
            <ul class="nav__list" aria-labelledby={headingId}>
              {group.items.map(item)}
            </ul>
          </div>
        );
      })}
      {/* The previous version (v1 under /v1/) stays in reach while it is kept as the fallback. */}
      <a class="nav__classic" href={v1AppUrl()}>
        <Undo2 class="nav__icon" aria-hidden="true" />
        {t('nav.classicApp')}
      </a>
      <section class="nav__account" aria-label={t('nav.account')}>
        <p class="nav__account-name">{account.name}</p>
        {account.email && <p class="nav__account-email">{account.email}</p>}
        {others.length > 0 && (
          <ul class="nav__others" aria-label={t('accounts.switch')}>
            {others.map((other) => (
              <li key={other.uid}>
                <button type="button" class="nav__other" aria-label={t('accounts.switchTo', { name: other.name, email: other.email })} onClick={() => onSwitch(other.uid)}>
                  <span class="nav__other-mark" aria-hidden="true">
                    {[...other.name][0]?.toUpperCase()}
                  </span>
                  <span class="nav__other-text">
                    <span class="user-text clamp-1">{other.name}</span>
                    <span class="nav__account-email">{other.email}</span>
                  </span>
                  {other.pin && <Lock class="nav__other-lock" aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ul>
        )}
        <a
          class="nav__sign-out"
          href="#/settings/accounts"
          onClick={(e) => {
            if (!isPlainClick(e)) return;
            e.preventDefault();
            onSelect('/settings/accounts');
          }}
        >
          <Users class="nav__icon" aria-hidden="true" />
          {t(others.length > 0 ? 'accounts.manage' : 'accounts.add')}
        </a>
        <button type="button" class="nav__sign-out" onClick={onSignOut}>
          <LogOut class="nav__icon" aria-hidden="true" />
          {t('nav.signOut')}
        </button>
      </section>
    </div>
  );
}
