import { startOfLocalDay } from './dates';

// "What habits should fire today" — encodes the cadence semantics in
// one place so the QuestEngine (Phase 3) can reuse it.
export function isHabitDueToday(
  habit: {
    cadence: string; schedule: string | null; dueDate: Date | null;
    kind?: string; createdAt?: Date; lastCompletedOn?: Date | null;
  },
  today: Date = startOfLocalDay(),
): boolean {
  switch (habit.cadence) {
    case 'daily':
      return true;
    case 'weekly': {
      const sched = parseJson<{ daysOfWeek?: number[] }>(habit.schedule);
      // Default to Mondays if unspecified.
      return scheduledOrOwed(habit, sched?.daysOfWeek ?? [1], today);
    }
    case 'custom': {
      // Custom = an explicit weekday set; recurrence throttling is handled
      // separately by minIntervalDays at quest-generation time.
      const sched = parseJson<{ daysOfWeek?: number[] }>(habit.schedule);
      return scheduledOrOwed(habit, sched?.daysOfWeek ?? [], today);
    }
    case 'once': {
      if (!habit.dueDate) return false;
      const due = startOfLocalDay(new Date(habit.dueDate));
      return due.getTime() <= today.getTime(); // still owed until it's done (completing retires it)
    }
    default:
      return false;
  }
}

/**
 * A habit is due on its weekdays. A CHORE missed on its weekday stays owed until it's done:
 * the bins still need to go out on Tuesday.
 */
function scheduledOrOwed(
  habit: { kind?: string; createdAt?: Date; lastCompletedOn?: Date | null },
  days: number[],
  today: Date,
): boolean {
  if (days.includes(today.getDay())) return true;
  if (habit.kind !== 'chore' || !habit.createdAt) return false;
  const since = Math.max(
    startOfLocalDay(new Date(habit.createdAt)).getTime() - 1,
    habit.lastCompletedOn ? startOfLocalDay(new Date(habit.lastCompletedOn)).getTime() : 0,
  );
  for (let back = 1; back < 7; back++) {
    const day = new Date(today);
    day.setDate(day.getDate() - back);
    if (day.getTime() <= since) return false;
    if (days.includes(day.getDay())) return true;
  }
  return false;
}

function parseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try { return JSON.parse(raw) as T; } catch { return null; }
}
