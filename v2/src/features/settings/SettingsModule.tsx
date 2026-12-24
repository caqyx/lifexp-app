// Settings (v1 Settings; docs/v2/PLAN.md 9, stage 4): a list of sections, each on its
// own address (#/settings/<section>), so Back returns to the list. The list says
// what each section is set to now. Settings that belong to one module stay there
// (chores in Obowiązki, the limit and categories in Pieniądze); the list links to them.
import { useEffect, useRef } from 'preact/hooks';
import type { ComponentType } from 'preact';
import { Bell, Blocks, ClipboardCheck, Palette, ShieldCheck, Trophy, UserRound, Wallet } from 'lucide-preact';
import { OPTIONAL_MODULES, isModuleOn } from '@/domain/modules';
import type { Profile } from '@/domain/profile';
import { DAILY_LIMIT_DEFAULT } from '@/domain/points';
import { language, locale, t } from '@/i18n';
import type { RouteProps } from '@/lib/route-match';
import { formatInteger } from '@/lib/format';
import { formatClock } from '@/lib/dates';
import { sortedHours } from '@/domain/push';
import { accounts } from '@/stores/accounts';
import { account } from '@/stores/session';
import { customTheme, themePreference } from '@/stores/theme';
import { ButtonLink } from '@/ui/components/ButtonLink';
import { EmptyState, IconTile, List, ListRow } from '@/ui/components/Display';
import { Card, Page, Section, Stack } from '@/ui/components/Layout';
import { AccountsSection } from './AccountsSection';
import { AccountSection } from './AccountSection';
import { ActivitiesSection } from './ActivitiesSection';
import { AppearanceSection } from './AppearanceSection';
import { ConsistencySection } from './ConsistencySection';
import { CrashReportsSection } from './CrashReportsSection';
import { ExportSection } from './ExportSection';
import { ModulesSection } from './ModulesSection';
import { NotificationsSection } from './NotificationsSection';
import { PointsSection } from './PointsSection';
import { StyleSection } from './StyleSection';
import './settings.css';

type Part = ComponentType<{ uid: string; profile: Profile }>;

/** Each section and its parts, top to bottom. */
const SECTIONS = {
  modules: [ModulesSection],
  appearance: [AppearanceSection, StyleSection],
  account: [AccountsSection, AccountSection],
  notifications: [NotificationsSection],
  points: [PointsSection, ActivitiesSection],
  data: [ExportSection, CrashReportsSection, ConsistencySection],
} as const satisfies Record<string, readonly Part[]>;

type SectionId = keyof typeof SECTIONS;

/** Parts with an address of their own: it opens their section, scrolled to them (owner, 2026-12-22: fewer sections). */
const PARTS: Readonly<Record<string, { section: SectionId; part: number }>> = {
  style: { section: 'appearance', part: 1 },
  accounts: { section: 'account', part: 0 },
  activities: { section: 'points', part: 1 },
  consistency: { section: 'data', part: 2 },
};

const isSection = (id: string): id is SectionId => Object.hasOwn(SECTIONS, id);
const partOf = (id: string) => (Object.hasOwn(PARTS, id) ? PARTS[id] : undefined);

function SectionParts({ section, part, uid, profile }: { section: SectionId; part: number; uid: string; profile: Profile }) {
  const target = useRef<HTMLDivElement>(null);
  // After the shell has put the new screen at its top (AppShell).
  useEffect(() => {
    if (part > 0) target.current?.scrollIntoView();
  }, [section, part]);
  const parts: readonly Part[] = SECTIONS[section];
  return (
    <Stack>
      {parts.map((Body, i) => (
        <div key={i} ref={i === part ? target : undefined} class={`settings-part${part > 0 && i === part ? ' settings-part--target' : ''}`}>
          <Stack>
            <Body uid={uid} profile={profile} />
          </Stack>
        </div>
      ))}
    </Stack>
  );
}

function Home({ profile }: { profile: Profile }) {
  const theme = themePreference.value;
  const appearance = [
    customTheme.value ? t('settings.ownTheme') : `${t(`settings.families.${theme.family}`)} · ${t(`settings.modes.${theme.mode}`)}`,
    t(`settings.languages.${language.value}`),
  ].join(' · ');
  return (
    <Page>
      <Stack>
        <Section title={t('settings.app')}>
          <Card padding="none">
            <List label={t('settings.app')}>
              <ListRow
                leading={
                  <IconTile>
                    <Blocks />
                  </IconTile>
                }
                title={t('settings.modules')}
                meta={t('settings.modulesMeta', {
                  on: OPTIONAL_MODULES.filter((id) => isModuleOn(id, profile)).length,
                  all: OPTIONAL_MODULES.length,
                })}
                href="#/settings/modules"
              />
              <ListRow
                leading={
                  <IconTile>
                    <Palette />
                  </IconTile>
                }
                title={t('settings.appearance')}
                meta={appearance}
                href="#/settings/appearance"
              />
              <ListRow
                leading={
                  <IconTile>
                    <UserRound />
                  </IconTile>
                }
                title={t('settings.account')}
                meta={[profile.name, ...(accounts.value.length > 1 ? [t('accounts.count', { count: accounts.value.length })] : [])].join(' · ')}
                href="#/settings/account"
              />
              <ListRow
                leading={
                  <IconTile>
                    <Bell />
                  </IconTile>
                }
                title={t('settings.notifications')}
                meta={
                  profile.notifHours.length
                    ? sortedHours(profile.notifHours)
                        .map((h) => formatClock(h * 60, locale()))
                        .join(', ')
                    : t('settings.push.noHoursShort')
                }
                href="#/settings/notifications"
              />
              <ListRow
                leading={
                  <IconTile>
                    <Trophy />
                  </IconTile>
                }
                title={t('settings.points')}
                meta={t('settings.pointsMeta', { limit: formatInteger(profile.dailyLimit ?? DAILY_LIMIT_DEFAULT, locale()) })}
                href="#/settings/points"
              />
              <ListRow
                leading={
                  <IconTile>
                    <ShieldCheck />
                  </IconTile>
                }
                title={t('settings.data')}
                meta={t('settings.dataMeta')}
                href="#/settings/data"
              />
            </List>
          </Card>
        </Section>
        <Section title={t('settings.inModules')}>
          <Card padding="none">
            <List label={t('settings.inModules')}>
              <ListRow
                leading={
                  <IconTile>
                    <ClipboardCheck />
                  </IconTile>
                }
                title={t('nav.chores')}
                meta={t('settings.choresMeta')}
                href="#/chores/defs"
              />
              <ListRow
                leading={
                  <IconTile>
                    <Wallet />
                  </IconTile>
                }
                title={t('nav.money')}
                meta={t('settings.moneyMeta')}
                href="#/money/settings"
              />
            </List>
          </Card>
        </Section>
      </Stack>
    </Page>
  );
}

export default function SettingsModule({ params }: RouteProps) {
  const current = account.value;
  if (!current) return null;
  const id = params.section;
  if (!id) return <Home profile={current.profile} />;

  const back = (
    <div class="settings-back">
      <ButtonLink variant="quiet" href="#/settings">
        ‹ {t('nav.settings')}
      </ButtonLink>
    </div>
  );
  const { section, part } = partOf(id) ?? { section: id, part: 0 };
  if (!isSection(section)) {
    return (
      <Page>
        {back}
        <Card>
          <EmptyState title={t('settings.notFound')} />
        </Card>
      </Page>
    );
  }
  return (
    <Page>
      {back}
      <h2 class="settings-title">{t(`settings.${section}`)}</h2>
      <SectionParts section={section} part={part} uid={current.user.uid} profile={current.profile} />
    </Page>
  );
}
