import { describe, expect, it } from 'vitest';
import { isHabitDueToday } from './habitDue';

const day = (d: number) => new Date(2026, 11, d); // Dec 2026: the 3rd is a Thursday
const base = { schedule: null, dueDate: null, createdAt: day(1), lastCompletedOn: null };

describe('isHabitDueToday', () => {
  it('keeps a one-off due from its date until it is done', () => {
    const task = { ...base, kind: 'chore', cadence: 'once', dueDate: day(3) };
    expect([2, 3, 4, 20].map(d => isHabitDueToday(task, day(d)))).toEqual([false, true, true, true]);
  });

  it('keeps a missed weekly chore owed, but not before its first scheduled day', () => {
    const chore = { ...base, kind: 'chore', cadence: 'weekly', schedule: '{"daysOfWeek":[3]}' };
    expect([1, 2, 3, 5].map(d => isHabitDueToday(chore, day(d)))).toEqual([false, true, true, true]);
    expect(isHabitDueToday({ ...chore, lastCompletedOn: day(2) }, day(3))).toBe(false);
    expect(isHabitDueToday({ ...chore, lastCompletedOn: day(5) }, day(8))).toBe(false);
  });

  it('leaves habits on their own weekdays', () => {
    const habit = { ...base, kind: 'habit', cadence: 'weekly', schedule: '{"daysOfWeek":[3]}' };
    expect([2, 3].map(d => isHabitDueToday(habit, day(d)))).toEqual([true, false]);
  });
});
