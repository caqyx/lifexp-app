// What ticking a task says, the same in the list, the calendar, Today and Ex-us.
import type { TaskReward } from '@/domain/tasks';
import { t } from '@/i18n';
import type { ToastInput } from '@/ui/toast';

export function rewardText(reward: TaskReward): string {
  switch (reward.kind) {
    case 'points':
      return t('tasks.pointsEarned', { count: reward.points });
    case 'late':
      return t('tasks.lateNoPoints');
    case 'limit':
      return t('tasks.limitNoPoints', { limit: reward.limit });
    case 'already':
      return t('tasks.alreadyDone');
  }
}

export function rewardToast(reward: TaskReward): ToastInput {
  return { message: rewardText(reward), tone: reward.kind === 'points' ? 'positive' : undefined };
}
