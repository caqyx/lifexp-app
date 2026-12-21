// The statistics overview (#/stats; st-1, owner 2026-12-21): a period of the person's
// choice against the one before it — the figures, the points day by day, what they came
// from and the gaming — then what does not depend on it: the rhythm of the week, the map
// of the last weeks, the facts (v1's, GOLDEN G14) and the totals. Nothing here writes.
import { ArrowDownRight, ArrowUpRight, Lightbulb, Minus } from 'lucide-preact';
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { Activity, DayLog } from '@/domain/activity';
import {
  allTime,
  byWeek,
  changePercent,
  heatWeeks,
  LONGEST,
  overview,
  PERIODS,
  pointShares,
  weekdayAverages,
  type Compared,
  type HeatDay,
  type Overview,
  type Period,
} from '@/domain/overview';
import { generalRate, levelOf, pointsToGrosze } from '@/domain/points';
import type { Profile } from '@/domain/profile';
import { groupName, statsFacts, statsWeeks, topActivities, type StatsDay, type StatsFact } from '@/domain/stats';
import { streakOf } from '@/domain/streak';
import { formatDuration } from '@/features/shared/activity';
import { locale, t } from '@/i18n';
import { addDays, dayKey, entryDayKey, formatDayKey, formatDayMonth, formatDayShort, formatWeekdayLong, formatWeekdayShort, weekOf } from '@/lib/dates';
import { formatInteger } from '@/lib/format';
import { formatMoney } from '@/lib/money';
import { periodActivities, stats as statsSources, watchPeriodActivities, watchStats } from '@/stores/stats';
import { BarChart, type BarDatum } from '@/ui/components/BarChart';
import { EmphasisText, EmptyState, Skeleton } from '@/ui/components/Display';
import { SegmentedControl } from '@/ui/components/Fields';
import { Card, Section } from '@/ui/components/Layout';

const SHARES_MAX = 6;
const HEAT_WEEKS = 16;

const pointsText = (n: number) => t('units.points', { points: formatInteger(n, locale()) });

// ── The figures ──

/** "▲ 24% więcej": the direction as an arrow and in words, never by colour alone. */
function Change({ compared, neutral = false }: { compared: Compared; neutral?: boolean }) {
  const percent = changePercent(compared);
  if (percent === null) return <span class="stats-change">{t(compared.value > 0 ? 'stats.changeNew' : 'stats.changeNone')}</span>;
  const direction = percent > 0 ? 'up' : percent < 0 ? 'down' : 'same';
  const Icon = direction === 'up' ? ArrowUpRight : direction === 'down' ? ArrowDownRight : Minus;
  return (
    <span class={`stats-change${neutral ? '' : ` stats-change--${direction}`}`}>
      <Icon aria-hidden="true" />
      {t(`stats.change.${direction}`, { percent: formatInteger(Math.abs(percent), locale()) })}
    </span>
  );
}

function Figure({ label, value, children }: { label: string; value: string; children: ComponentChildren }) {
  return (
    <Card>
      <dl class="stats-figure">
        <dt class="stats-figure__label">{label}</dt>
        <dd class="stats-figure__value numeric">{value}</dd>
        <dd class="stats-figure__change">{children}</dd>
      </dl>
    </Card>
  );
}

function Figures({ data, period, profile, activities }: { data: Overview; period: Period; profile: Profile; activities: readonly Activity[] | undefined }) {
  const lang = locale();
  const rate = generalRate(profile.rateGeneral.zloty, profile.rateGeneral.points);
  const minutes = activities?.reduce((sum, a) => sum + a.duration, 0);
  return (
    <div class="stats-figures ui-stagger">
      <Figure label={t('stats.figures.points')} value={formatInteger(data.points.value, lang)}>
        <Change compared={data.points} />
      </Figure>
      <Figure label={t('stats.figures.worth')} value={formatMoney(pointsToGrosze(data.points.value, rate), lang)}>
        {t('stats.figures.worthNote')}
      </Figure>
      <Figure label={t('stats.figures.average')} value={pointsText(data.average.value)}>
        <Change compared={data.average} />
      </Figure>
      <Figure label={t('stats.figures.activeDays')} value={t('stats.figures.daysOf', { value: data.activeDays.value, all: period })}>
        <Change compared={data.activeDays} />
      </Figure>
      <Figure label={t('stats.figures.time')} value={minutes === undefined ? '…' : formatDuration(minutes)}>
        {activities ? t('stats.figures.entries', { count: activities.length }) : '…'}
      </Figure>
      <Figure label={t('stats.figures.gaming')} value={formatDuration(data.gamingMinutes.value)}>
        <Change compared={data.gamingMinutes} neutral />
      </Figure>
    </div>
  );
}

// ── The charts ──

/** The period as bars: a day each, or (twelve weeks) a week each. */
function periodBars(data: Overview, period: Period, today: string, pick: (d: { points: number; gamingMinutes: number }) => number, unit: (n: number) => string): BarDatum[] {
  const lang = locale();
  const bar = (key: string, label: string, title: string, value: number, current: boolean): BarDatum => ({
    key,
    label,
    value,
    valueText: formatInteger(value, lang),
    title,
    valueLabel: unit(value),
    description: t('stats.dayValue', { day: title, value: unit(value) }),
    current,
  });
  if (period === 84) {
    return byWeek(data.days).map((week, i, all) =>
      bar(week.from, formatDayShort(week.from, lang), t('stats.weekFromTo', { from: formatDayMonth(week.from, lang), to: formatDayMonth(week.to, lang) }), pick(week), i === all.length - 1),
    );
  }
  return data.days.map((day) =>
    bar(day.key, period === 7 ? formatWeekdayShort(day.key, lang) : formatDayShort(day.key, lang), formatDayKey(day.key, lang), pick(day), day.key === today),
  );
}

function Chart({ title, note, data, every, emptyText }: { title: string; note?: string | null; data: BarDatum[]; every: number; emptyText: string }) {
  return (
    <Section title={title}>
      <Card>
        <BarChart label={title} data={data} labelEvery={every} emptyText={emptyText} />
        {note && <p class="stats-chart-note">{note}</p>}
      </Card>
    </Section>
  );
}

function Shares({ activities, names }: { activities: readonly Activity[]; names: ReadonlyMap<string, string> }) {
  const shares = pointShares(activities, SHARES_MAX);
  return (
    <Section title={t('stats.shares')}>
      <Card padding={shares.length === 0 ? 'none' : 'md'}>
        {shares.length === 0 ? (
          <EmptyState title={t('stats.noTop')} />
        ) : (
          <ol class="stats-shares ui-stagger" aria-label={t('stats.shares')}>
            {shares.map((s) => (
              <li key={`${s.type}:${s.typeName ?? ''}`} class="stats-share" style={{ '--share': String(s.share) }}>
                <span class="stats-share__top">
                  <span class="stats-share__name user-text clamp-1">{groupName(s, names)}</span>
                  <span class="stats-share__points numeric">{pointsText(s.points)}</span>
                </span>
                <span class="stats-share__track" aria-hidden="true">
                  <span class="stats-share__bar" />
                </span>
                <span class="stats-share__meta numeric">
                  {[t('stats.sharePercent', { percent: Math.round(s.share * 100) }), t('stats.topCount', { count: s.count }), s.minutes > 0 ? formatDuration(s.minutes) : null]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </Section>
  );
}

function Rhythm({ logs, today }: { logs: ReadonlyMap<string, DayLog>; today: string }) {
  const lang = locale();
  const averages = weekdayAverages(logs, today, LONGEST);
  const top = Math.max(...averages);
  const week = weekOf(today);
  const best = top > 0 ? week[averages.indexOf(top)] : undefined;
  return (
    <Chart
      title={t('stats.rhythm')}
      note={best ? t('stats.rhythmBest', { day: formatWeekdayLong(best, lang), points: top }) : null}
      every={1}
      emptyText={t('charts.noPoints')}
      data={week.map((key, i) => {
        const value = averages[i] ?? 0;
        const day = formatWeekdayLong(key, lang);
        return {
          key: String(i),
          label: formatWeekdayShort(key, lang),
          value,
          valueText: formatInteger(value, lang),
          title: day,
          valueLabel: t('stats.onAverage', { points: value }),
          description: t('stats.dayValue', { day, value: t('stats.onAverage', { points: value }) }),
          current: key === best,
        };
      })}
    />
  );
}

/** Sixteen weeks as squares, the fuller the more points; the day pointed at is written under them. */
function HeatMap({ logs, today }: { logs: ReadonlyMap<string, DayLog>; today: string }) {
  const lang = locale();
  const weeks = heatWeeks(logs, today, HEAT_WEEKS);
  const days = weeks.flat();
  const active = days.filter((d) => d.points > 0).length;
  const [picked, setPicked] = useState<HeatDay | null>(null);
  const shown = picked ?? days[days.length - 1]!;
  const pick = (e: PointerEvent) => {
    const key = (e.target as HTMLElement).dataset.day;
    const day = key && days.find((d) => d.key === key);
    if (day) setPicked(day);
  };
  return (
    <Section title={t('stats.map')}>
      <Card>
        <div
          class="stats-map"
          role="img"
          aria-label={t('stats.mapLabel', { active, all: days.length })}
          style={{ '--weeks': String(HEAT_WEEKS) }}
          onPointerDown={pick}
          onPointerMove={pick}
        >
          {weeks.map((week) => (
            <span key={week[0]!.key} class="stats-map__week">
              {week.map((d) => (
                <span key={d.key} data-day={d.key} class={`stats-map__day stats-map__day--${d.level}${d.key === shown.key ? ' stats-map__day--shown' : ''}`} />
              ))}
            </span>
          ))}
        </div>
        <div class="stats-map__foot">
          <p class="numeric" aria-live="polite">
            {t('stats.dayValue', { day: formatDayKey(shown.key, lang), value: pointsText(shown.points) })}
          </p>
          <p class="stats-map__legend" aria-hidden="true">
            {t('stats.mapLess')}
            {([0, 1, 2, 3, 4] as const).map((level) => (
              <span key={level} class={`stats-map__day stats-map__day--${level}`} />
            ))}
            {t('stats.mapMore')}
          </p>
        </div>
      </Card>
    </Section>
  );
}

// ── The facts and the totals ──

function factText(fact: StatsFact, names: ReadonlyMap<string, string>): string {
  const lang = locale();
  switch (fact.kind) {
    case 'favoriteActivity':
      return t('stats.fact.favoriteActivity', { name: groupName(fact, names), count: fact.count });
    case 'moreThisWeek':
      return t('stats.fact.moreThisWeek', { diff: fact.diff, cur: fact.cur, prev: fact.prev });
    case 'moreLastWeek':
      return t('stats.fact.moreLastWeek', { diff: fact.diff });
    case 'sameAsLastWeek':
      return t('stats.fact.sameAsLastWeek', { cur: fact.cur });
    case 'weekMoney':
      return t('stats.fact.weekMoney', { amount: formatMoney(fact.grosze, lang) });
    case 'gamedMoreThisWeek':
      return t('stats.fact.gamedMoreThisWeek', { diff: formatDuration(fact.minutes) });
    case 'gamedLessThisWeek':
      return t('stats.fact.gamedLessThisWeek', { diff: formatDuration(fact.minutes) });
    case 'bestDay':
      return t('stats.fact.bestDay', { day: formatWeekdayLong(fact.day, lang), points: fact.points });
  }
}

function Facts({ facts, names }: { facts: readonly StatsFact[]; names: ReadonlyMap<string, string> }) {
  // v1 hides the card when there is nothing to say.
  if (facts.length === 0) return null;
  return (
    <Section title={t('stats.facts')}>
      <Card>
        <ul class="stats-facts ui-stagger" aria-label={t('stats.facts')}>
          {facts.map((fact) => (
            <li key={fact.kind} class="stats-fact">
              <Lightbulb aria-hidden="true" />
              <p>
                <EmphasisText text={factText(fact, names)} />
              </p>
            </li>
          ))}
        </ul>
      </Card>
    </Section>
  );
}

function Totals({ profile, logs, today }: { profile: Profile; logs: ReadonlyMap<string, DayLog>; today: string }) {
  const lang = locale();
  const { activeDays, bestStreak } = allTime(logs);
  const current = streakOf(profile.streakFreezeLastUsed, logs, today).streak.days;
  const rows: readonly [string, string][] = [
    [t('stats.totalEarned'), pointsText(profile.points.earnedAllTime)],
    [t('stats.totalSpent'), pointsText(profile.points.spentAllTime)],
    [t('stats.level'), formatInteger(levelOf(profile.points.earnedAllTime).level, lang)],
    [t('stats.streakNow'), t('stats.days', { count: current })],
    // The freeze can carry the present streak past the longest unbroken run.
    [t('stats.streakBest'), t('stats.days', { count: Math.max(bestStreak, current) })],
    [t('stats.activeDaysAll'), t('stats.days', { count: activeDays })],
  ];
  return (
    <Section title={t('stats.totals')}>
      <Card padding="none">
        <dl class="stats-totals">
          {rows.map(([label, value]) => (
            <div key={label} class="stats-total">
              <dt>{label}</dt>
              <dd class="numeric">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </Section>
  );
}

function Loading() {
  return (
    <Card>
      <Skeleton lines={4} />
    </Card>
  );
}

export function OverviewView({ uid, profile }: { uid: string; profile: Profile }) {
  useEffect(() => watchStats(uid), [uid]);
  useEffect(() => watchPeriodActivities(uid), [uid]);
  const [period, setPeriod] = useState<Period>(7);
  const { days: logs, latest, activityNames: names, failed } = statsSources.value;
  const today = dayKey(new Date(), profile.dayKeyMode);
  const from = addDays(today, -period + 1);
  const within = periodActivities.value?.filter((a) => {
    const day = entryDayKey(a.at, profile.dayKeyMode, profile.localDaysSince);
    return day >= from && day <= today;
  });

  const data = logs && overview(logs, today, period);
  const name = t(`stats.period.${period}`);
  const every = period === 30 ? 7 : period === 84 ? 3 : 1;
  const bestNote = (best: StatsDay | null) => (best ? t('stats.bestOf', { day: formatDayKey(best.key, locale()), points: best.points }) : null);

  return (
    <>
      {failed && (
        <p class="stats-error" role="alert">
          {t('stats.loadFailed')}
        </p>
      )}
      <SegmentedControl
        label={t('stats.periodLabel')}
        hideLabel
        value={String(period)}
        options={PERIODS.map((p) => ({ value: String(p), label: t(`stats.period.${p}`) }))}
        onChange={(value) => setPeriod(Number(value) as Period)}
      />
      {data ? (
        <>
          <Figures data={data} period={period} profile={profile} activities={within} />
          <p class="stats-figures-note">{t('stats.comparedTo', { period: name })}</p>
          <Chart
            title={t('stats.pointsChart', { period: name })}
            note={bestNote(data.best)}
            data={periodBars(data, period, today, (d) => d.points, pointsText)}
            every={every}
            emptyText={t('charts.noPoints')}
          />
        </>
      ) : (
        <Loading />
      )}
      {within && names ? <Shares activities={within} names={names} /> : <Loading />}
      {data && logs && (
        <>
          <Chart
            title={t('stats.gamingChart', { period: name })}
            data={periodBars(data, period, today, (d) => d.gamingMinutes, formatDuration)}
            every={every}
            emptyText={t('charts.noGaming')}
          />
          <HeatMap logs={logs} today={today} />
          <Rhythm logs={logs} today={today} />
          {latest && names && (
            <Facts facts={statsFacts(statsWeeks(logs, today), topActivities(latest), generalRate(profile.rateGeneral.zloty, profile.rateGeneral.points))} names={names} />
          )}
          <Totals profile={profile} logs={logs} today={today} />
        </>
      )}
    </>
  );
}
