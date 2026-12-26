// Menu content (docs/v2/PLAN.md 7.4), generated from the registry: modules in
// labelled sections (registry NAV_SECTIONS), each module's icon next to its name (D9). Right-hand metadata ("2 po terminie") arrives with
// the modules' data (stage 2+).
import { Sparkles } from 'lucide-preact';
import { isModuleOn, type ModuleChoice } from '@/domain/modules';
import { t } from '@/i18n';
import { isParent } from '@/stores/parent';
import { AccountMenu, type Account } from './AccountMenu';
import { isPlainClick } from './links';
import { featureHref, featurePath, navSections, type FeatureDef, type ModuleId } from './registry';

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
      <AccountMenu account={account} onSelect={onSelect} onSignOut={onSignOut} onSwitch={onSwitch} />
    </div>
  );
}
