/**
 * One-off tasks ("call the dentist"). A task is a `cadence: once` chore; when it is due it also
 * gets a quest on today's board. Every way of adding one (Quick Capture, Operations, the API)
 * comes through here, so none of them can leave a due task off Today.
 *
 * A WEATHER task (one with a weatherRule, like Brent's yard jobs) also comes up on any day its
 * rule is met, even before its due date; the due date, if it has one, is only the backstop.
 */
import type { Habit, Prisma } from '@prisma/client';
import { prisma } from '../server';
import { AppError } from '../middleware/errorHandler';
import { startOfLocalDay } from '../utils/dates';
import type { WeatherRule } from './WeatherService';
import { goodDaysFor, isGoodToday } from './forecast';

/** Server-fixed reward: the user types a name only. */
const TASK_XP = 8;
const TASK_MIN = 15;

export interface NewTask {
  title: string;
  description?: string | null;
  /** Local day it's due. Left out: today, or no date at all for a weather task. */
  dueDate?: Date;
  estMinutes?: number;
  projectId?: string | null;
  /** Weather condition (none = a normal task). */
  weatherRule?: WeatherRule | null;
}

/** Is today one of this weather rule's good days, for this user? */
export async function goodToday(userId: string, rule: WeatherRule | null | undefined): Promise<boolean> {
  if (!rule) return false;
  return isGoodToday((await goodDaysFor(prisma, userId))(rule));
}

/**
 * Put a one-off on today's board when it's due, or (a weather task) when today is one of its good
 * days. Ad-hoc: it pays out but doesn't gate the daily clear. Only a due one carries over; a
 * good-day one that isn't done waits for the next good day.
 */
export async function questForOneOff(tx: Prisma.TransactionClient, habit: Habit, opts: { goodToday?: boolean } = {}) {
  const today = startOfLocalDay();
  if (habit.cadence !== 'once' || habit.polarity !== 'do' || !habit.isActive || habit.lastCompletedOn) return null;
  const due = !!habit.dueDate && startOfLocalDay(habit.dueDate) <= today;
  const goodDay = !!habit.weatherRule && !!opts.goodToday;
  if (!due && !goodDay) return null;
  const onBoard = await tx.quest.findFirst({
    where: { userId: habit.userId, questDate: today, source: 'habit', sourceId: habit.id }, select: { id: true },
  });
  if (onBoard) return null;
  return tx.quest.create({
    data: {
      userId: habit.userId, moduleId: habit.moduleId, questDate: today,
      title: habit.title, description: habit.description || habit.title,
      difficulty: habit.difficulty, xpReward: habit.baseXp,
      source: 'habit', sourceId: habit.id, habitId: habit.id,
      estMinutes: habit.estMinutes, carryOver: due, adhoc: true, originDate: today,
      meta: goodDay ? JSON.stringify({ goodDay: true }) : null,
    },
  });
}

export async function addTask(userId: string, task: NewTask) {
  const mod = await prisma.module.findUnique({
    where: { userId_key: { userId, key: 'chores' } },
    select: { id: true },
  });
  if (!mod) throw new AppError('module missing — re-run seed', 500);

  const rule = task.weatherRule ?? null;
  const good = await goodToday(userId, rule);
  const { habit, quest } = await prisma.$transaction(async (tx) => {
    const habit = await tx.habit.create({
      data: {
        userId, moduleId: mod.id, kind: 'chore', cadence: 'once',
        title: task.title, description: task.description ?? null,
        // A weather task with no date waits for its weather instead of being due today.
        dueDate: task.dueDate ? startOfLocalDay(task.dueDate) : rule ? null : startOfLocalDay(),
        baseXp: TASK_XP, difficulty: 'easy', estMinutes: task.estMinutes ?? TASK_MIN,
        projectId: task.projectId ?? null,
        weatherRule: rule ? JSON.stringify(rule) : null,
      },
    });
    return { habit, quest: await questForOneOff(tx, habit, { goodToday: good }) };
  });

  if (quest) (globalThis as any).wsService?.broadcastGameEvent?.(userId, 'quest-created', { questId: quest.id });
  return { habit, quest };
}

/** What a quest asks for, in plain words (its title may be a themed name). */
export const questTask = (q: { title: string; description: string; adhoc: boolean }): string =>
  (q.adhoc ? q.title : q.description || q.title).slice(0, 200);
