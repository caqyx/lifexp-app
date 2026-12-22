// Records the achievements earned now (G4), wherever they were earned: mounted by the app
// shell, so income in Money counts without opening Today. The streak and the day's
// points come from the day logs Today or Statistics has loaded. Renders nothing.
import { useEffect, useState } from 'preact/hooks';
import { achievementInput, newAchievements } from '@/domain/achievements';
import type { Profile } from '@/domain/profile';
import { streakOf } from '@/domain/streak';
import { t } from '@/i18n';
import { dayKey } from '@/lib/dates';
import type { Navigate } from '@/lib/route-match';
import { awardAchievements } from '@/services/progress';
import { recallAdmin } from '@/stores/admin';
import { account } from '@/stores/session';
import { stats } from '@/stores/stats';
import { today as todaySources } from '@/stores/today';
import { showToast } from '@/ui/toast';
import { achievementName, celebrateSuccess } from './achievements';

/** How long a new achievement waits, so it follows what was just done. */
const BADGE_AFTER_MS = 700;
/** The record needs the server; when it did not get through, it is tried again. */
const RETRY_MS = 20_000;

export default function AchievementRecorder({ navigate }: { navigate: Navigate }) {
  const current = account.value;
  const uid = current?.user.uid;
  // Only an account with a verified address can be the admin's (firestore.rules): others are not asked about.
  const verified = current?.user.emailVerified ?? false;
  useEffect(() => {
    if (uid && verified) recallAdmin(uid);
  }, [uid, verified]);
  return current ? <Recorder uid={current.user.uid} profile={current.profile} navigate={navigate} /> : null;
}

function Recorder({ uid, profile, navigate }: { uid: string; profile: Profile; navigate: Navigate }) {
  const [attempt, setAttempt] = useState(0);
  const days = todaySources.value.days ?? stats.value.days;
  const todayKey = dayKey(new Date(), profile.dayKeyMode);
  const input = achievementInput(profile, {
    streak: days ? streakOf(profile.streakFreezeLastUsed, days, todayKey).streak.days : 0,
    pointsToday: days?.get(todayKey)?.pointsEarned ?? 0,
  });
  const due = newAchievements(profile.achievements, input)
    .map((a) => a.id)
    .join(',');

  useEffect(() => {
    if (!due) return;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let left = false;
    const again = () => setAttempt((n) => n + 1);
    awardAchievements(uid, profile.achievements, input)
      .then((added) => {
        if (added.length === 0) return;
        // After the answer to the tap that earned it ("+20 pkt"), which waits for the same write.
        setTimeout(() => {
          showToast({
            message: t('today.newBadge', { list: added.map((a) => achievementName(a.id)).join(', ') }),
            tone: 'positive',
            durationMs: 5000,
            notice: true,
            action: { label: t('today.newBadgeSee'), onAction: () => navigate('/stats/achievements') },
          });
          celebrateSuccess();
        }, BADGE_AFTER_MS);
      })
      .catch(() => {
        if (!left) retry = setTimeout(again, RETRY_MS);
      });
    addEventListener('online', again);
    return () => {
      left = true;
      clearTimeout(retry);
      removeEventListener('online', again);
    };
  }, [uid, due, attempt]);
  return null;
}
