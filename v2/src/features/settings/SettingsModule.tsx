// Settings (v1 Settings; docs/v2/PLAN.md 9, stage 4): a list of sections, each on its
// own address (#/settings/<section>), so Back returns to the list. The list says
// what each section is set to now. Settings that belong to one module stay there
// (chores in Obowiązki, the limit and categories in Pieniądze); the list links to them.
import { Bell, Blocks, ClipboardCheck, Palette, ShieldCheck, Sparkles, Trophy, UserRound, Users, Wallet, Zap } from 'lucide-preact';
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
import { ModulesSection } from './ModulesSection';
import { NotificationsSection } from './NotificationsSection';
import { PointsSection } from './PointsSection';
import { StyleSection } from './StyleSection';
import './settings.css';

const SECTIONS = {
  modules: ModulesSection,
  appearance: AppearanceSection,
  style: StyleSection,
  account: AccountSection,
  accounts: AccountsSection,
  notifications: NotificationsSection,
  points: PointsSection,
  activities: ActivitiesSection,
  consistency: ConsistencySection,
} as const;

type SectionId = keyof typeof SECTIONS;

function isSection(id: string): id is SectionId {
  return Object.hasOwn(SECTIONS, id);
}

function Home({ profile }: { profile: Profile }) {
  const theme = themePreference.value;
  const appearance = [
    customTheme.value ? t('settings.ownTheme') : `${t(`settings.families.${theme.family}`)} · ${t(`settings.modes.${theme.mode}`)}`,
    t(`settings.languages.${language.value}`),
  ].join(' · ');
  return (
    <Page>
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
                  <Sparkles />
                </IconTile>
              }
              title={t('settings.style')}
              meta={t('settings.styleMeta')}
              href="#/settings/style"
            />
            <ListRow
              leading={
                <IconTile>
                  <UserRound />
                </IconTile>
              }
              title={t('settings.account')}
              meta={profile.name}
              href="#/settings/account"
            />
            <ListRow
              leading={
                <IconTile>
                  <Users />
                </IconTile>
              }
              title={t('settings.accounts')}
              meta={t('accounts.count', { count: Math.max(1, accounts.value.length) })}
              href="#/settings/accounts"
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
                  <Zap />
                </IconTile>
              }
              title={t('settings.activities')}
              meta={t('settings.activitiesMeta')}
              href="#/settings/activities"
            />
            <ListRow
              leading={
                <IconTile>
                  <ShieldCheck />
                </IconTile>
              }
              title={t('settings.consistency')}
              meta={t('settings.consistencyMeta')}
              href="#/settings/consistency"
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
  if (!isSection(id)) {
    return (
      <Page>
        {back}
        <Card>
          <EmptyState title={t('settings.notFound')} />
        </Card>
      </Page>
    );
  }
  const Body = SECTIONS[id];
  return (
    <Page>
      {back}
      <h2 class="settings-title">{t(`settings.${id}`)}</h2>
      <Stack>
        <Body uid={current.user.uid} profile={current.profile} />
      </Stack>
    </Page>
  );
}
