import { describe, expect, test } from 'vitest';
import { creditPoints } from './activity';
import { canAddTask, completionPoints, groupTasks, taskProblem, TASKS_MAX, TASK_TEXT_MAX, type Task } from './tasks';

const TODAY = '2026-09-30';

let n = 0;
const task = (patch: Partial<Task> = {}): Task => ({
  id: `t${(n += 1)}`,
  text: 'Zadanie',
  dueDate: TODAY,
  size: 'S',
  done: false,
  createdAt: new Date('2026-09-20T10:00:00Z'),
  penaltyApplied: false,
  ...patch,
});

describe('what a task done earns', () => {
  test('in time, the due day included: 5, 10 or 20 points by size', () => {
    expect(completionPoints(task({ dueDate: TODAY, size: 'S' }), TODAY)).toBe(5);
    expect(completionPoints(task({ dueDate: TODAY, size: 'M' }), TODAY)).toBe(10);
    expect(completionPoints(task({ dueDate: '2026-10-05', size: 'L' }), TODAY)).toBe(20);
  });

  test('after the due day, or without one, nothing', () => {
    expect(completionPoints(task({ dueDate: '2026-09-29', size: 'L' }), TODAY)).toBe(0);
    expect(completionPoints(task({ dueDate: null, size: 'L' }), TODAY)).toBe(0);
  });

  test('never more than what is left of the daily limit (G1)', () => {
    expect(creditPoints(20, 0, 150).points).toBe(20);
    expect(creditPoints(20, 142, 150).points).toBe(8);
    expect(creditPoints(20, 150, null).points).toBe(0);
  });
});

describe('task rules (v1 saveTodo, openTodoForm', () => {
  test('text, a due date and not in the past', () => {
    expect(taskProblem({ text: '  ', dueDate: TODAY, size: 'S' }, TODAY)).toBe('textRequired');
    expect(taskProblem({ text: 'x', dueDate: '', size: 'S' }, TODAY)).toBe('dueRequired');
    expect(taskProblem({ text: 'x', dueDate: '2026-09-29', size: 'S' }, TODAY)).toBe('dueInPast');
    expect(taskProblem({ text: 'x', dueDate: TODAY, size: 'S' }, TODAY)).toBeNull();
  });

  test("the text stops at v1's 500 characters (a command has no field to stop it), spaces around aside", () => {
    expect(taskProblem({ text: 'x'.repeat(TASK_TEXT_MAX), dueDate: TODAY, size: 'S' }, TODAY)).toBeNull();
    expect(taskProblem({ text: ` ${'x'.repeat(TASK_TEXT_MAX)}  `, dueDate: TODAY, size: 'S' }, TODAY)).toBeNull();
    expect(taskProblem({ text: 'x'.repeat(TASK_TEXT_MAX + 1), dueDate: TODAY, size: 'S' }, TODAY)).toBe('textTooLong');
    // Emoji count as v1's maxlength counts them: UTF-16 units.
    expect(taskProblem({ text: '🧹'.repeat(250), dueDate: TODAY, size: 'S' }, TODAY)).toBeNull();
    expect(taskProblem({ text: '🧹'.repeat(251), dueDate: TODAY, size: 'S' }, TODAY)).toBe('textTooLong');
  });

  test('30 tasks block a new one, done ones included', () => {
    expect(canAddTask(Array.from({ length: TASKS_MAX }, () => task({ done: true })))).toBe(false);
    expect(canAddTask(Array.from({ length: TASKS_MAX - 1 }, () => task()))).toBe(true);
  });
});

describe('groups', () => {
  test('overdue, today, later by due date, done last', () => {
    const later = task({ dueDate: '2026-10-10' });
    const sooner = task({ dueDate: '2026-10-01' });
    const late = task({ dueDate: '2026-09-01' });
    const now = task({ dueDate: TODAY });
    const done = task({ done: true });
    expect(groupTasks([later, done, now, late, sooner], TODAY)).toEqual({
      overdue: [late],
      today: [now],
      later: [sooner, later],
      done: [done],
    });
  });
});
