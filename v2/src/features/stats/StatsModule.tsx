// Statistics (docs/v2/PLAN.md 9, stage 2c), read-only: the overview at #/stats,
// the full activity history at #/stats/history and the achievements at
// #/stats/achievements, one module with three views.
import type { RouteProps } from '@/lib/route-match';
import { t } from '@/i18n';
import { account } from '@/stores/session';
import { Page, Stack } from '@/ui/components/Layout';
import { ViewPanel, ViewSwitch } from '@/ui/components/ViewSwitch';
import { AchievementsView } from './AchievementsView';
import { HistoryView } from './HistoryView';
import { OverviewView } from './OverviewView';
import './stats.css';

const VIEWS = [
  { path: '/stats', label: 'stats.overview' },
  { path: '/stats/history', label: 'stats.history' },
  { path: '/stats/achievements', label: 'stats.badges' },
] as const;

export default function StatsModule({ path }: RouteProps) {
  const current = account.value;
  if (!current) return null;
  const at = Math.max(0, VIEWS.findIndex((v) => v.path === path));

  return (
    <Page>
      <Stack>
        <ViewSwitch
          label={t('stats.views')}
          links={VIEWS.map((v, i) => ({ href: `#${v.path}`, label: t(v.label), current: i === at }))}
        />
        <ViewPanel index={at}>
          {at === 1 ? (
            <HistoryView uid={current.user.uid} />
          ) : at === 2 ? (
            <AchievementsView uid={current.user.uid} profile={current.profile} />
          ) : (
            <OverviewView uid={current.user.uid} profile={current.profile} />
          )}
        </ViewPanel>
      </Stack>
    </Page>
  );
}
