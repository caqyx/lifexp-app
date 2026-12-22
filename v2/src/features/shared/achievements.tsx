// An achievement's mark: a drawn icon in a medal (owner, 2026-12-21: signs, not emoji).
import {
  Banknote,
  CalendarHeart,
  Coins,
  Crown,
  Flame,
  Gem,
  HandCoins,
  Landmark,
  type LucideIcon,
  PiggyBank,
  ShoppingBag,
  Sparkles,
  WalletCards,
  Zap,
} from 'lucide-preact';
import type { Achievement, AchievementId } from '@/domain/achievements';
import { rewardsInForce } from '@/domain/rewards';
import { t } from '@/i18n';
import { heldAchievements } from '@/stores/achievements';
import { account } from '@/stores/session';
import { celebrate } from '@/ui/celebrate';
import './achievements.css';

const ICONS: Record<AchievementId, LucideIcon> = {
  first_activity: Sparkles,
  pts_1000: Coins,
  pts_5000: Gem,
  first_purchase: ShoppingBag,
  streak_7: Flame,
  streak_30: CalendarHeart,
  daily_limit: Zap,
  money_100: Banknote,
  money_500: HandCoins,
  money_1000: PiggyBank,
  money_2500: WalletCards,
  money_5000: Landmark,
  money_10000: Crown,
};

export function AchievementMark({ achievement, earned }: { achievement: Achievement; earned: boolean }) {
  const Icon = ICONS[achievement.id];
  return (
    <span class={`badge-mark badge-mark--${earned ? achievement.tier : 'locked'}`} aria-hidden="true">
      <Icon />
    </span>
  );
}

export const achievementName = (id: AchievementId): string => t(`achievements.${id}.name`);

/** The burst the person chose, for a success anywhere in the app. */
export function celebrateSuccess(): void {
  const profile = account.peek()?.profile;
  if (profile) celebrate(rewardsInForce(profile.rewards, heldAchievements(profile)).celebration);
}
