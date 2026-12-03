/**
 * /api/v1 — external REST API (bearer token auth via user API keys).
 *
 * GET /api/v1/today — today's quest summary (same data as the internal
 *   /api/quests/today endpoint, with the same lazy-generation side effect).
 * GET /api/v1/tasks — open one-off tasks (so a caller can see what's already there).
 * POST /api/v1/tasks — add tasks: { tasks: [{ title, due?: "YYYY-MM-DD", minutes?, notes? }] }.
 */
import express from 'express';
import { z } from 'zod';
import { prisma } from '../server';
import { AuthRequest } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { QuestEngine } from '../services/QuestEngine';
import { addTask } from '../services/tasks';
import { startOfLocalDay } from '../utils/dates';

const router = express.Router();
let _engine: QuestEngine | null = null;
const engine = () => (_engine ??= new QuestEngine(prisma));

function parseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try { return JSON.parse(raw) as T; } catch { return null; }
}

/**
 * GET /api/v1/today
 *
 * Returns today's quests for the authenticated user (authenticated via a
 * user-generated API key). Mirrors the /api/quests/today response shape so
 * external consumers can rely on the same contract.
 */
router.get('/today', asyncHandler(async (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const today = startOfLocalDay();

  const result = await engine().ensureToday(userId);

  const quests = await prisma.quest.findMany({
    where: { userId, questDate: today },
    orderBy: [{ status: 'asc' }, { difficulty: 'asc' }, { createdAt: 'asc' }],
    include: { module: { select: { key: true, name: true, color: true, icon: true } } },
  });

  const grouped: Record<string, unknown[]> = {};
  let xpAvailable = 0;
  let xpEarned = 0;
  let completedCount = 0;
  let plannedCount = 0;

  for (const q of quests) {
    const key = q.module.key;
    (grouped[key] ??= []).push({ ...q, meta: parseJson(q.meta) });

    if (q.adhoc) continue;
    plannedCount += 1;

    if (q.status === 'completed') {
      completedCount += 1;
      xpEarned += q.xpReward;
    } else if (q.status === 'pending') {
      const target = Math.max(1, q.targetCount);
      if (target > 1 && q.currentCount > 0) {
        const dripped = Math.floor((q.xpReward * q.currentCount) / target);
        xpEarned += dripped;
        xpAvailable += q.xpReward - dripped;
      } else {
        xpAvailable += q.xpReward;
      }
    }
  }

  res.json({
    questDate: today,
    generated: result.generated,
    generator: result.generator,
    totalCount: plannedCount,
    completedCount,
    xpAvailable,
    xpEarned,
    byModule: grouped,
  });
}));

router.get('/tasks', asyncHandler(async (req: AuthRequest, res) => {
  const tasks = await prisma.habit.findMany({
    where: { userId: req.user!.id, cadence: 'once', isActive: true, polarity: 'do' },
    orderBy: { dueDate: 'asc' },
    select: { id: true, title: true, description: true, dueDate: true, estMinutes: true },
  });
  res.json({
    tasks: tasks.map(t => ({
      id: t.id, title: t.title, notes: t.description, minutes: t.estMinutes,
      due: t.dueDate && localDay(t.dueDate),
    })),
  });
}));

const localDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** "YYYY-MM-DD" as that day here (new Date(string) would read it as UTC). */
const dueDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform((s, ctx) => {
  const [y, m, d] = s.split('-').map(Number);
  const day = new Date(y, m - 1, d);
  if (localDay(day) !== s) { ctx.addIssue({ code: 'custom', message: 'not a real date' }); return z.NEVER; }
  return day;
});

const tasksSchema = z.object({
  tasks: z.array(z.object({
    title: z.string().trim().min(1).max(200),
    due: dueDay.optional(),
    minutes: z.number().int().min(1).max(1440).optional(),
    notes: z.string().trim().max(1000).optional(),
  })).min(1).max(50),
});

router.post('/tasks', asyncHandler(async (req: AuthRequest, res) => {
  const { tasks } = tasksSchema.parse(req.body);
  const added = [];
  for (const t of tasks) {
    const { habit, quest } = await addTask(req.user!.id, {
      title: t.title, dueDate: t.due, estMinutes: t.minutes, description: t.notes || null,
    });
    added.push({ id: habit.id, title: habit.title, due: localDay(habit.dueDate!), onToday: !!quest });
  }
  res.status(201).json({ added });
}));

export default router;
