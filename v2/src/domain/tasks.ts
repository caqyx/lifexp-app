// Tasks (v1 notes.js:33-137, 561-683; docs/v2/GOLDEN.md G9). A task has a due date
// (the device's local calendar, G13) and a size; done in time it earns the size's
// points, under the daily limit like an activity. v1's PC build is gone from v2 (owner,
// 2026-12-21): its field stays in the profile for v1, v2 neither shows nor changes it,
// and a task past its date costs nothing. Everything here is pure.

/** v1 TODOS_MAX: every task counts, done ones too. */
export const TASKS_MAX = 30;
/** v1's task field (maxlength="500"). */
export const TASK_TEXT_MAX = 500;

export type TaskSize = 'S' | 'M' | 'L';
export const TASK_SIZES: readonly TaskSize[] = ['S', 'M', 'L'];
/** What a task done in time earns (owner, 2026-12-21). */
export const SIZE_POINTS: Readonly<Record<TaskSize, number>> = { S: 5, M: 10, L: 20 };

/** The type of a finished task's entry in `activities` (with its typeName, which v1 shows as it is). */
export const TASK_ACTIVITY = '__task__';

/** users/{uid}/todos/{id}. */
export interface Task {
  id: string;
  /** Markdown, as in v1. */
  text: string;
  /** Local "YYYY-MM-DD"; null only for a malformed document. */
  dueDate: string | null;
  size: TaskSize;
  done: boolean;
  createdAt: Date | null;
  penaltyApplied: boolean;
}

export interface TaskDraft {
  text: string;
  dueDate: string;
  size: TaskSize;
}

export type TaskProblem = 'textRequired' | 'textTooLong' | 'dueRequired' | 'dueInPast';

/**
 * v1 saveTodo(): text (trimmed, at most v1's 500 characters: the sheet's field stops
 * there, a command does not), a due date, not before today (local). Also on edit.
 */
export function taskProblem(draft: TaskDraft, today: string): TaskProblem | null {
  if (!draft.text.trim()) return 'textRequired';
  if (draft.text.trim().length > TASK_TEXT_MAX) return 'textTooLong';
  if (!draft.dueDate) return 'dueRequired';
  if (draft.dueDate < today) return 'dueInPast';
  return null;
}

export function normalizedTaskDraft(draft: TaskDraft): TaskDraft {
  return { text: draft.text.trim(), dueDate: draft.dueDate, size: draft.size };
}

/** v1 openTodoForm(): a new task only below the limit. */
export function canAddTask(tasks: readonly Task[]): boolean {
  return tasks.length < TASKS_MAX;
}

/** Not done and past its due day (the due day itself still counts as in time, G9.6). */
export function isOverdue(task: Task, today: string): boolean {
  return !task.done && task.dueDate !== null && task.dueDate < today;
}

/** Points only when done on or before the due day; a late one is just done. */
export function completionPoints(task: Task, today: string): number {
  return task.dueDate !== null && today <= task.dueDate ? SIZE_POINTS[task.size] : 0;
}

/** What ticking a task brought. */
export type TaskReward =
  | { kind: 'points'; points: number }
  /** Past its due day. */
  | { kind: 'late' }
  /** In time, but nothing was left of the daily limit. */
  | { kind: 'limit'; limit: number }
  /** Another tab or device had ticked it already. */
  | { kind: 'already' };

export interface TaskGroups {
  overdue: Task[];
  today: Task[];
  later: Task[];
  done: Task[];
}

/** For the list: what is late, today's, the rest by due date (soonest first), done ones last, newest first. */
export function groupTasks(tasks: readonly Task[], today: string): TaskGroups {
  const byDue = (a: Task, b: Task) => (a.dueDate ?? '').localeCompare(b.dueDate ?? '');
  const byCreated = (a: Task, b: Task) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0);
  return {
    overdue: tasks.filter((t) => isOverdue(t, today)).sort(byDue),
    today: tasks.filter((t) => !t.done && t.dueDate === today).sort(byDue),
    later: tasks.filter((t) => !t.done && !isOverdue(t, today) && t.dueDate !== today).sort(byDue),
    done: tasks.filter((t) => t.done).sort(byCreated),
  };
}
