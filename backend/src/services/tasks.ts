/**
 * One-off tasks ("call the dentist"). A task is a `cadence: once` chore; when it is due it also
 * gets a quest on today's board. Every way of adding one (Quick Capture, Operations, the API)
 * comes through here, so none of them can leave a due task off Today.
 */
import type { Habit, Prisma } from '@prisma/client';
import { prisma } from '../server';
import { AppError } from '../middleware/errorHandler';
import { startOfLocalDay } from '../utils/dates';

/** Server-fixed reward: the user types a name only. */
const TASK_XP = 8;
const TASK_MIN = 15;

export interface NewTask {
  title: string;
  description?: string | null;
  /** Local day it's due; today when left out. */
  dueDate?: Date;
  estMinutes?: number;
  projectId?: string | null;
}

/** Put a due one-off on today's board. Ad-hoc: it pays out but doesn't gate the daily clear. */
export async function questForOneOff(tx: Prisma.TransactionClient, habit: Habit) {
  const today = startOfLocalDay();
  if (habit.cadence !== 'once' || habit.polarity !== 'do' || habit.weatherRule) return null;
  if (!habit.dueDate || startOfLocalDay(habit.dueDate) > today) return null;
  return tx.quest.create({
    data: {
      userId: habit.userId, moduleId: habit.moduleId, questDate: today,
      title: habit.title, description: habit.description || habit.title,
      difficulty: habit.difficulty, xpReward: habit.baseXp,
      source: 'habit', sourceId: habit.id, habitId: habit.id,
      estMinutes: habit.estMinutes, carryOver: true, adhoc: true, originDate: today,
    },
  });
}

export async function addTask(userId: string, task: NewTask) {
  const mod = await prisma.module.findUnique({
    where: { userId_key: { userId, key: 'chores' } },
    select: { id: true },
  });
  if (!mod) throw new AppError('module missing — re-run seed', 500);

  const { habit, quest } = await prisma.$transaction(async (tx) => {
    const habit = await tx.habit.create({
      data: {
        userId, moduleId: mod.id, kind: 'chore', cadence: 'once',
        title: task.title, description: task.description ?? null,
        dueDate: startOfLocalDay(task.dueDate ?? new Date()),
        baseXp: TASK_XP, difficulty: 'easy', estMinutes: task.estMinutes ?? TASK_MIN,
        projectId: task.projectId ?? null,
      },
    });
    return { habit, quest: await questForOneOff(tx, habit) };
  });

  if (quest) (globalThis as any).wsService?.broadcastGameEvent?.(userId, 'quest-created', { questId: quest.id });
  return { habit, quest };
}

/** What a quest asks for, in plain words (its title may be a themed name). */
export const questTask = (q: { title: string; description: string; adhoc: boolean }): string =>
  (q.adhoc ? q.title : q.description || q.title).slice(0, 200);
