// users/{uid}/todos (docs/v2/PLAN.md 9, stage 3a; GOLDEN G9). A change of a task alone
// is one write, queued offline like any other. Ticking one moves points, so it is a
// transaction, like logging an activity (repos/activities): the task, its entry in the
// history, the day's log and the profile's points change together, on the server's
// numbers, and two tabs cannot earn the same task twice. It needs the server.
import { collection, deleteDoc, doc, increment, onSnapshot, orderBy, query, runTransaction, setDoc, updateDoc } from 'firebase/firestore';
import { creditPoints } from '@/domain/activity';
import { completionPoints, TASK_ACTIVITY, type Task, type TaskDraft, type TaskReward } from '@/domain/tasks';
import { dayKey } from '@/lib/dates';
import { newActivityData } from '../converters/activity';
import { numberOr } from '../converters/fields';
import { newTaskData, taskEditData, taskFromData } from '../converters/tasks';
import { db } from '../firebase';

type OnError = (error: unknown) => void;

const tasksOf = (uid: string) => collection(db, 'users', uid, 'todos');
const userOf = (uid: string) => doc(db, 'users', uid);

/** Every task, newest first (v1's query). */
export function watchTasks(uid: string, onChange: (tasks: Task[]) => void, onError: OnError) {
  return onSnapshot(
    query(tasksOf(uid), orderBy('createdAt', 'desc')),
    (snap) => onChange(snap.docs.map((d) => taskFromData(d.id, d.data()))),
    onError,
  );
}

export function newTaskId(uid: string): string {
  return doc(tasksOf(uid)).id;
}

export function addTask(uid: string, id: string, draft: TaskDraft, now: Date): Promise<void> {
  return setDoc(doc(tasksOf(uid), id), newTaskData(draft, now));
}

export function editTask(uid: string, id: string, draft: TaskDraft): Promise<void> {
  return updateDoc(doc(tasksOf(uid), id), taskEditData(draft));
}

/** New in v2 (v1 has no delete): the task goes, the points it earned stay. */
export function removeTask(uid: string, id: string): Promise<void> {
  return deleteDoc(doc(tasksOf(uid), id));
}

export interface CompletedTask {
  /** The local day of the tap. */
  today: string;
  now: Date;
  /** The entry's name in the history ("Zadanie"). */
  name: string;
  /** What the entry says: the task in short. */
  describe: (text: string) => string;
}

/** Done is final; in time it earns the size's points, up to what is left of the daily limit (G1). */
export function completeTask(uid: string, id: string, { today, now, name, describe }: CompletedTask): Promise<TaskReward> {
  return runTransaction(db, async (tx): Promise<TaskReward> => {
    const taskRef = doc(tasksOf(uid), id);
    const taskSnap = await tx.get(taskRef);
    const task = taskSnap.exists() ? taskFromData(taskSnap.id, taskSnap.data()) : null;
    if (!task || task.done) return { kind: 'already' };
    const earned = completionPoints(task, today);
    if (earned === 0) {
      tx.update(taskRef, { done: true });
      return { kind: 'late' };
    }
    const user = (await tx.get(userOf(uid))).data();
    const dayRef = doc(db, 'users', uid, 'dailyLog', dayKey(now, user?.dayKeyMode === 'local' ? 'local' : 'utc'));
    const day = await tx.get(dayRef);
    const { points, limit } = creditPoints(earned, day.exists() ? numberOr(day.data().pointsEarned) : 0, numberOr(user?.dailyLimit));
    tx.update(taskRef, { done: true });
    if (points === 0) return { kind: 'limit', limit };
    tx.set(
      doc(collection(db, 'users', uid, 'activities')),
      newActivityData({ type: TASK_ACTIVITY, typeName: name, minutes: 0, points, desc: describe(task.text), now }),
    );
    if (day.exists()) tx.update(dayRef, { pointsEarned: increment(points) });
    else tx.set(dayRef, { pointsEarned: points, gamingMinutes: 0 });
    tx.update(userOf(uid), { 'points.total': increment(points), 'points.earnedAllTime': increment(points) });
    return { kind: 'points', points };
  });
}

/** Undo of a delete: the same document back under the same id. */
export function restoreTask(uid: string, task: Task): Promise<void> {
  return setDoc(doc(tasksOf(uid), task.id), {
    text: task.text,
    dueDate: task.dueDate ?? '',
    size: task.size,
    done: task.done,
    createdAt: (task.createdAt ?? new Date()).toISOString(),
    penaltyApplied: task.penaltyApplied,
  });
}
