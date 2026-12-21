// Plan (pl-1, owner 2026-12-21): tasks and the calendar as one module. One switch over
// four views — the list of tasks, then the day, the week and the month, where tasks and
// events stand together — and the event categories behind a link. Each view keeps the
// address it had (#/tasks, #/calendar…), so links and reminders still lead to it.
import { t } from '@/i18n';
import type { RouteProps } from '@/lib/route-match';
import { Page, Stack } from '@/ui/components/Layout';
import { ViewPanel, ViewSwitch } from '@/ui/components/ViewSwitch';
import { CalendarViews, type CalendarView } from '@/features/calendar/CalendarViews';
import { TaskList } from '@/features/tasks/TaskList';

type View = 'list' | CalendarView;

const VIEW_PATHS: Readonly<Record<View, string>> = {
  list: '/tasks',
  day: '/calendar/day',
  week: '/calendar/week',
  month: '/calendar',
  categories: '/calendar/categories',
};
/** The switch, left to right; categories are a setting of the calendar, not a view of the plan. */
const SWITCHED = ['list', 'day', 'week', 'month'] as const;
const VIEWS: readonly View[] = [...SWITCHED, 'categories'];

function viewOf(path: string): View {
  if (path.startsWith('/tasks')) return 'list';
  return VIEWS.find((v) => VIEW_PATHS[v] === path) ?? 'month';
}

export default function PlanModule(props: RouteProps) {
  const view = viewOf(props.path);
  return (
    <Page>
      <Stack>
        <ViewSwitch
          label={t('calendar.views')}
          links={SWITCHED.map((v) => ({ href: `#${VIEW_PATHS[v]}`, label: t(`calendar.view.${v}`), current: v === view }))}
        />
        {view === 'list' ? (
          <ViewPanel index={0}>
            <TaskList {...props} />
          </ViewPanel>
        ) : (
          <CalendarViews {...props} view={view} index={VIEWS.indexOf(view)} />
        )}
      </Stack>
    </Page>
  );
}
