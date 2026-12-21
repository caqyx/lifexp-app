// Task use cases (docs/v2/PLAN.md 9, stage 3a; GOLDEN G9): the rules of
// domain/tasks, then the repository's write. Writes that touch only a task return
// at once with a `saved` promise (queued offline); ticking one moves points, so it
// runs as a transaction and is awaited (it needs the server).
import {
  addTask,
  completeTask as completeInStore,
  editTask,
  newTaskId,
  removeTask,
  restoreTask,
} from '@/data/repos/tasks';
import {
  canAddTask,
  normalizedTaskDraft,
  taskProblem,
  type Task,
  type TaskDraft,
  type TaskProblem,
  type TaskReward,
} from '@/domain/tasks';
import { noteExcerpt } from '@/domain/notes';
import { t } from '@/i18n';
import { localDayKey } from '@/lib/dates';

export type TaskRejection = TaskProblem | 'limit';

export type TaskSaveResult = { ok: true; id: string; saved: Promise<void> } | { ok: false; problem: TaskRejection };


/** v1 openTodoForm() + saveTodo(): the limit, then the task. */
export function createTask(
  uid: string,
  draft: TaskDraft,
  tasks: readonly Task[],
  today: string,
  now = new Date(),
): TaskSaveResult {
  if (!canAddTask(tasks)) return { ok: false, problem: 'limit' };
  const problem = taskProblem(draft, today);
  if (problem) return { ok: false, problem };
  const id = newTaskId(uid);
  const clean = normalizedTaskDraft(draft);
  return { ok: true, id, saved: addTask(uid, id, clean, now) };
}

/** v1 saveTodo() on edit: the same checks, the due date included. */
export function updateTask(uid: string, id: string, draft: TaskDraft, today: string): TaskSaveResult {
  const problem = taskProblem(draft, today);
  if (problem) return { ok: false, problem };
  return { ok: true, id, saved: editTask(uid, id, normalizedTaskDraft(draft)) };
}

/** The history shows a task by its first words. */
const DESC_MAX = 80;

/**
 * Ticks the task off; resolves to what it earned. In time or late is decided on the
 * local day of the tap (`now`), not of the screen's last render: a screen left open
 * over midnight must not count a task due yesterday as done in time.
 */
export function completeTask(uid: string, id: string, now = new Date()): Promise<TaskReward> {
  return completeInStore(uid, id, {
    today: localDayKey(now),
    now,
    name: t('tasks.activityName'),
    describe: (text) => noteExcerpt(text, DESC_MAX),
  });
}

/** Undo of a task just created (Ex-us "Cofnij"): the document goes again. */
export function removeCreatedTask(uid: string, id: string): Promise<void> {
  return removeTask(uid, id);
}

/** New in v2. `undo` puts the same document back. */
export function deleteTask(uid: string, task: Task): { saved: Promise<void>; undo: () => Promise<void> } {
  return { saved: removeTask(uid, task.id), undo: () => restoreTask(uid, task) };
}
