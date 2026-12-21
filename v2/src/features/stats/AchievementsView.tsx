// Achievements (#/stats/achievements, rw-1): every badge with its condition, how far it
// is and what it unlocks. The choices themselves are in Settings → Nagrody i styl.
import { Check, Lock } from 'lucide-preact';
import { useEffect } from 'preact/hooks';
import { achievementProgress, ACHIEVEMENTS, type Achievement, type AchievementProgress } from '@/domain/achievements';
import { DAILY_LIMIT_DEFAULT } from '@/domain/points';
import type { Profile } from '@/domain/profile';
import { streakOf } from '@/domain/streak';
import { AchievementMark, achievementName } from '@/features/shared/achievements';
import { locale, t } from '@/i18n';
import { dayKey } from '@/lib/dates';
import { formatInteger } from '@/lib/format';
import { formatMoney } from '@/lib/money';
import { stats as statsSources, watchStats } from '@/stores/stats';
import { ButtonLink } from '@/ui/components/ButtonLink';
import { ProgressBar } from '@/ui/components/Display';
import { Card, Section } from '@/ui/components/Layout';

function progressText({ value, target, unit }: AchievementProgress): string | null {
  const lang = locale();
  const shown = Math.min(value, target);
  switch (unit) {
    case 'none':
      return null;
    case 'grosze':
      return `${formatMoney(shown, lang)} / ${formatMoney(target, lang)}`;
    case 'points':
      return `${formatInteger(shown, lang)} / ${t('units.points', { points: formatInteger(target, lang) })}`;
    case 'days':
      return t('achievementsView.days', { value: shown, target });
  }
}

function Row({ achievement, earned, progress }: { achievement: Achievement; earned: boolean; progress: AchievementProgress }) {
  const text = earned ? null : progressText(progress);
  return (
    <li class={`badge-row${earned ? ' badge-row--earned' : ''}`}>
      <AchievementMark achievement={achievement} earned={earned} />
      <div class="badge-row__body">
        <p class="badge-row__name">
          {achievementName(achievement.id)}
          {earned && (
            <span class="badge-row__done">
              <Check aria-hidden="true" />
              {t('stats.badgeEarned')}
            </span>
          )}
        </p>
        <p class="badge-row__desc">{t(`achievements.${achievement.id}.desc`)}</p>
        {text && (
          <div class="badge-row__progress">
            <ProgressBar value={progress.value / progress.target} label={`${achievementName(achievement.id)}: ${text}`} />
            <span class="numeric" aria-hidden="true">
              {text}
            </span>
          </div>
        )}
        <p class="badge-row__reward">
          {!earned && <Lock aria-hidden="true" />}
          {t(earned ? 'achievementsView.unlocked' : 'achievementsView.unlocks', { what: t(`achievementsView.rewards.${achievement.id}`) })}
        </p>
      </div>
    </li>
  );
}

export function AchievementsView({ uid, profile }: { uid: string; profile: Profile }) {
  useEffect(() => watchStats(uid), [uid]);
  const { days } = statsSources.value;
  const today = dayKey(new Date(), profile.dayKeyMode);
  const held = profile.achievements;
  const input = {
    earnedAllTime: profile.points.earnedAllTime,
    spentAllTime: profile.points.spentAllTime,
    streak: days ? streakOf(profile.streakFreezeLastUsed, days, today).streak.days : 0,
    pointsToday: days?.get(today)?.pointsEarned ?? 0,
    dailyLimit: profile.dailyLimit || DAILY_LIMIT_DEFAULT,
    moneyIncomeAllTime: profile.moneyIncomeAllTime,
  };
  const earned = ACHIEVEMENTS.filter((a) => held.includes(a.id));
  const left = ACHIEVEMENTS.filter((a) => !held.includes(a.id));
  const rows = (list: readonly Achievement[], label: string) => (
    <Card padding="none">
      <ul class="badge-list ui-stagger" aria-label={label}>
        {list.map((a) => (
          <Row key={a.id} achievement={a} earned={held.includes(a.id)} progress={achievementProgress(a.id, input)} />
        ))}
      </ul>
    </Card>
  );
  return (
    <>
      <Card>
        <div class="badge-summary">
          <div>
            <p class="badge-summary__count numeric" data-testid="badges-count">
              {t('stats.badgesCount', { count: earned.length, total: ACHIEVEMENTS.length })}
            </p>
            <p class="stats-note">{t('achievementsView.lead')}</p>
          </div>
          <ButtonLink variant="secondary" href="#/settings/style">
            {t('achievementsView.choose')}
          </ButtonLink>
        </div>
        <ProgressBar value={earned.length / ACHIEVEMENTS.length} label={t('achievementsView.all')} />
      </Card>
      {left.length > 0 && <Section title={t('achievementsView.left')}>{rows(left, t('achievementsView.left'))}</Section>}
      {earned.length > 0 && <Section title={t('achievementsView.earned')}>{rows(earned, t('achievementsView.earned'))}</Section>}
    </>
  );
}
