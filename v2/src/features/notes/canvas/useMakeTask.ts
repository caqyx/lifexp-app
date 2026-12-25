// "Do zadań" (nb-1): a text on the canvas becomes a task in Plan, due today, medium.
import { useEffect, useRef } from 'preact/hooks';
import { t } from '@/i18n';
import { localDayKey } from '@/lib/dates';
import type { Navigate } from '@/lib/route-match';
import { createTask } from '@/services/tasks';
import { tasks, watchTasks } from '@/stores/tasks';
import { showToast } from '@/ui/toast';

export interface TaskMaker {
  /** Returns the new task's id, or null when it was not made (the toast says why). */
  make: (text: string) => string | null;
  /** Whether what was made into a task still is one: the task may have been deleted in Plan. */
  isTask: (item: { task?: string } | undefined) => boolean;
}

export function useMakeTask(uid: string, navigate: Navigate): TaskMaker {
  useEffect(() => watchTasks(uid), [uid]);
  // Just made: a task before the list has it.
  const fresh = useRef(new Set<string>());
  const { list } = tasks.value;
  for (const { id } of list ?? []) fresh.current.delete(id);
  const known = new Set(list?.map((task) => task.id));
  const isTask: TaskMaker['isTask'] = (item) => !!item?.task && (!list || known.has(item.task) || fresh.current.has(item.task));
  const make = (text: string) => {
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
    fresh.current.add(result.id);
    return result.id;
  };
  return { make, isTask };
}
