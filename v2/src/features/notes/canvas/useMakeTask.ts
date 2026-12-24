// "Do zadań" (nb-1): a text on the canvas becomes a task in Plan, due today, medium.
import { useEffect } from 'preact/hooks';
import { t } from '@/i18n';
import { localDayKey } from '@/lib/dates';
import type { Navigate } from '@/lib/route-match';
import { createTask } from '@/services/tasks';
import { tasks, watchTasks } from '@/stores/tasks';
import { showToast } from '@/ui/toast';

/** Returns the new task's id, or null when it was not made (the toast says why). */
export function useMakeTask(uid: string, navigate: Navigate): (text: string) => string | null {
  useEffect(() => watchTasks(uid), [uid]);
  return (text) => {
    const list = tasks.peek().list;
    if (!list) {
      showToast({ message: t('canvas.taskFailed'), tone: 'negative' });
      return null;
    }
    const today = localDayKey(new Date());
    const result = createTask(uid, { text: text.replace(/\s+/g, ' '), dueDate: today, size: 'M' }, list, today);
    if (!result.ok) {
      showToast({ message: t(result.problem === 'limit' ? 'canvas.taskLimit' : result.problem === 'textTooLong' ? 'canvas.taskTooLong' : 'canvas.taskFailed'), tone: 'negative' });
      return null;
    }
    result.saved.catch(() => showToast({ message: t('canvas.taskFailed'), tone: 'negative' }));
    showToast({ message: t('canvas.taskMade'), tone: 'positive', action: { label: t('canvas.taskSee'), onAction: () => navigate('/tasks') } });
    return result.id;
  };
}
