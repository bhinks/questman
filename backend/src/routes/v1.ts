/**
 * /api/v1 — external REST API (bearer token auth via user API keys).
 *
 * GET /api/v1/today — today's quest summary (same data as the internal
 *   /api/quests/today endpoint, with the same lazy-generation side effect), plus `metrics`:
 *   the day's logged vitals as [{ key, label, unit, value }] (e.g. weight, bpSys, bpDia).
 * GET /api/v1/tasks: open one-off tasks (so a caller can see what's already there), with each
 *   weather task's condition and its good days.
 * POST /api/v1/tasks: add tasks, { tasks: [{ title, due?: "YYYY-MM-DD", minutes?, notes?,
 *   outdoor?: true, weather?: { needsDry?, dryDaysBefore?, minTempF?, maxTempF? } }] }.
 *   `outdoor: true` is the Outdoor preset (a dry day, 2 dry days before, highs 60-75 °F); `weather`
 *   sets the condition itself (and wins over the preset where both say something). A weather task
 *   with no `due` has no date: it comes up on its good days. With a `due`, that date is a backstop.
 * GET /api/v1/habits: active recurring habits (so a caller can see what's already there).
 * POST /api/v1/habits: add habits, { habits: [{ title, cadence?: "daily"|"weekly", days?: [0-6],
 *   minutes?, notes? }] }. Weekly with no `days` means Mondays. Rewards are the server defaults.
 * GET /api/v1/projects: projects with their milestones and linked bosses.
 * POST /api/v1/projects: one project in one go, { name, notes?, ordered?,
 *   milestones?: [{ title, due? }], tasks?: [{ title, minutes?, notes? }],
 *   boss?: { name, unit? } }. The boss is a project boss linked to it, with one HP per milestone,
 *   so every milestone finished deals one hit (routes/bosses.ts). Rewards are the server defaults.
 * GET /api/v1/media: the Library (books, movies, shows, games): id, title, type, status, notes, and
 *   the details platform, genre, developer, publisher, releaseDate, players (null when unset).
 * POST /api/v1/media: add to the Library's backlog, { items: [{ title, type: "book"|"movie"|"show"|
 *   "game", notes?, platform?, genre?, developer?, publisher?, releaseDate?, players? }] } (up to
 *   500). A title already there (same title and type, any case) is skipped, as is a repeat within
 *   the batch, but its details fill any the existing item is missing (listed in `updated`; a
 *   detail already set is kept). Rewards are the server defaults.
 */
import express from 'express';
import { z } from 'zod';
import { prisma } from '../server';
import { AuthRequest } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { QuestEngine } from '../services/QuestEngine';
import { addTask } from '../services/tasks';
import { startOfLocalDay } from '../utils/dates';
import { WeatherRule, WeatherService } from '../services/WeatherService';
import { goodDaysFor } from '../services/forecast';
import { OUTDOOR_PRESET } from '../utils/goodDays';
import { addMediaItems } from '../services/mediaLibrary';
import { DETAIL_KEYS, MAX_DETAIL, MAX_IMPORT_ITEMS, MAX_TITLE, MEDIA_TYPES, pickDetails } from '../utils/mediaImport';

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

  const [metricRows, defs] = await Promise.all([
    prisma.dailyMetric.findMany({ where: { userId, date: today } }),
    prisma.metricDef.findMany({ where: { userId }, select: { key: true, label: true, unit: true, sortOrder: true } }),
  ]);
  const defBy = new Map(defs.map(d => [d.key, d]));
  const metrics = metricRows
    .map(r => ({ key: r.key, label: defBy.get(r.key)?.label ?? r.key, unit: defBy.get(r.key)?.unit ?? null,
                 value: r.value, order: defBy.get(r.key)?.sortOrder ?? 999 }))
    .sort((a, b) => a.order - b.order)
    .map(({ order: _order, ...m }) => m);

  res.json({
    metrics,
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
    select: { id: true, title: true, description: true, dueDate: true, estMinutes: true, weatherRule: true },
  });
  const daysFor = tasks.some(t => t.weatherRule) ? await goodDaysFor(prisma, req.user!.id) : null;
  res.json({
    tasks: tasks.map(t => {
      const rule = WeatherService.parseRule(t.weatherRule);
      const good = rule && daysFor ? daysFor(rule) : null;
      return {
        id: t.id, title: t.title, notes: t.description, minutes: t.estMinutes,
        due: t.dueDate ? localDay(t.dueDate) : null,
        weather: rule ? toApiWeather(rule) : null,
        // "YYYY-MM-DD" days in the next two weeks that meet the condition; null when it can't be
        // told (no location set in Settings: see goodDaysStatus, or the forecast is down).
        ...(good ? { goodDays: good.status === 'ok' ? good.days : null, goodDaysStatus: good.status } : {}),
      };
    }),
  });
}));

/** The API's names for a weather condition (dryDaysBefore reads better than dryDaysRequired). */
function toApiWeather(r: WeatherRule) {
  return {
    needsDry: !!r.needsDry,
    dryDaysBefore: r.dryDaysRequired ?? 0,
    minTempF: r.minTempF ?? null,
    maxTempF: r.maxTempF ?? null,
  };
}

const weatherSchema = z.object({
  needsDry: z.boolean().optional(),
  dryDaysBefore: z.number().int().min(0).max(14).optional(),
  minTempF: z.number().min(-40).max(140).nullable().optional(),
  maxTempF: z.number().min(-40).max(140).nullable().optional(),
}).strict();

/** `outdoor` and/or `weather` → the stored rule; neither → no rule (a normal task). */
function ruleFrom(outdoor: boolean | undefined, w: z.infer<typeof weatherSchema> | undefined): WeatherRule | null {
  if (!outdoor && !w) return null;
  const rule: WeatherRule = { ...(outdoor ? OUTDOOR_PRESET : { outdoor: true }) };
  if (w?.needsDry !== undefined) rule.needsDry = w.needsDry;
  if (w?.dryDaysBefore !== undefined) rule.dryDaysRequired = w.dryDaysBefore;
  if (w?.minTempF !== undefined) { if (w.minTempF === null) delete rule.minTempF; else rule.minTempF = w.minTempF; }
  if (w?.maxTempF !== undefined) { if (w.maxTempF === null) delete rule.maxTempF; else rule.maxTempF = w.maxTempF; }
  return rule;
}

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
    outdoor: z.boolean().optional(),
    weather: weatherSchema.optional(),
  })).min(1).max(50),
});

router.post('/tasks', asyncHandler(async (req: AuthRequest, res) => {
  const { tasks } = tasksSchema.parse(req.body);
  const added = [];
  for (const t of tasks) {
    const rule = ruleFrom(t.outdoor, t.weather);
    const { habit, quest } = await addTask(req.user!.id, {
      title: t.title, dueDate: t.due, estMinutes: t.minutes, description: t.notes || null, weatherRule: rule,
    });
    added.push({
      id: habit.id, title: habit.title, due: habit.dueDate ? localDay(habit.dueDate) : null,
      weather: rule ? toApiWeather(rule) : null, onToday: !!quest,
    });
  }
  res.status(201).json({ added });
}));

// --- habits -------------------------------------------------------------

router.get('/habits', asyncHandler(async (req: AuthRequest, res) => {
  const habits = await prisma.habit.findMany({
    where: { userId: req.user!.id, isActive: true, cadence: { not: 'once' } },
    orderBy: { createdAt: 'asc' },
    select: { id: true, kind: true, title: true, description: true, cadence: true, schedule: true, estMinutes: true },
  });
  res.json({
    habits: habits.map(h => ({
      id: h.id, kind: h.kind, title: h.title, notes: h.description, cadence: h.cadence,
      days: parseJson<{ daysOfWeek?: number[] }>(h.schedule)?.daysOfWeek ?? null, minutes: h.estMinutes,
    })),
  });
}));

const habitsSchema = z.object({
  habits: z.array(z.object({
    title: z.string().trim().min(1).max(200),
    cadence: z.enum(['daily', 'weekly']).default('daily'),
    days: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
    minutes: z.number().int().min(1).max(1440).optional(),
    notes: z.string().trim().max(1000).optional(),
  })).min(1).max(20),
});

router.post('/habits', asyncHandler(async (req: AuthRequest, res) => {
  const { habits } = habitsSchema.parse(req.body);
  const userId = req.user!.id;
  const mod = await prisma.module.findUnique({ where: { userId_key: { userId, key: 'habits' } }, select: { id: true } });
  if (!mod) throw new AppError('module missing — re-run seed', 500);
  const added = await prisma.$transaction(habits.map(h => prisma.habit.create({
    data: {
      userId, moduleId: mod.id, kind: 'habit', title: h.title, description: h.notes || null,
      cadence: h.cadence, estMinutes: h.minutes ?? null,
      schedule: h.cadence === 'weekly' && h.days ? JSON.stringify({ daysOfWeek: [...new Set(h.days)].sort() }) : null,
    },
  })));
  res.status(201).json({
    added: added.map(h => ({ id: h.id, title: h.title, cadence: h.cadence,
      days: parseJson<{ daysOfWeek?: number[] }>(h.schedule)?.daysOfWeek ?? null })),
  });
}));

// --- projects + bosses ---------------------------------------------------

router.get('/projects', asyncHandler(async (req: AuthRequest, res) => {
  const projects = await prisma.project.findMany({
    where: { userId: req.user!.id, status: { in: ['active', 'paused'] } },
    orderBy: { createdAt: 'asc' },
    include: {
      milestones: { orderBy: { sortOrder: 'asc' }, select: { id: true, title: true, done: true, dueDate: true } },
      tasks: { where: { done: false }, select: { id: true } },
      bosses: { select: { id: true, name: true, status: true, targetValue: true, currentValue: true } },
    },
  });
  res.json({
    projects: projects.map(p => ({
      id: p.id, name: p.name, notes: p.description, status: p.status, openTasks: p.tasks.length,
      milestones: p.milestones.map(m => ({ id: m.id, title: m.title, done: m.done, due: m.dueDate ? localDay(m.dueDate) : null })),
      bosses: p.bosses.map(b => ({ id: b.id, name: b.name, status: b.status, hp: b.currentValue, maxHp: b.targetValue })),
    })),
  });
}));

const projectSchema = z.object({
  name: z.string().trim().min(1).max(200),
  notes: z.string().trim().max(2000).optional(),
  ordered: z.boolean().optional(),
  milestones: z.array(z.object({ title: z.string().trim().min(1).max(300), due: dueDay.optional() })).max(100).optional(),
  tasks: z.array(z.object({
    title: z.string().trim().min(1).max(300),
    minutes: z.number().int().min(1).max(1440).optional(),
    notes: z.string().trim().max(2000).optional(),
  })).max(200).optional(),
  boss: z.object({ name: z.string().trim().min(1).max(200), unit: z.string().trim().max(20).optional() }).optional(),
}).refine(p => !p.boss || (p.milestones?.length ?? 0) > 0, { message: 'a boss needs at least one milestone (its HP)' });

router.post('/projects', asyncHandler(async (req: AuthRequest, res) => {
  const data = projectSchema.parse(req.body);
  const userId = req.user!.id;
  const mod = await prisma.module.findUnique({ where: { userId_key: { userId, key: 'projects' } }, select: { id: true } });
  if (!mod) throw new AppError('module missing — re-run seed', 500);
  const milestones = data.milestones ?? [];
  const tasks = data.tasks ?? [];
  const out = await prisma.$transaction(async (tx) => {
    const project = await tx.project.create({
      data: { userId, moduleId: mod.id, name: data.name, description: data.notes || null, ordered: data.ordered ?? false },
    });
    await tx.milestone.createMany({ data: milestones.map((m, i) => ({
      userId, projectId: project.id, title: m.title, dueDate: m.due ?? null, sortOrder: i,
    })) });
    await tx.projectTask.createMany({ data: tasks.map((t, i) => ({
      userId, projectId: project.id, title: t.title, description: t.notes || null,
      estMinutes: t.minutes ?? null, sortOrder: i,
    })) });
    const boss = data.boss ? await tx.boss.create({ data: {
      userId, name: data.boss.name, kind: 'project', direction: 'grind_down',
      targetValue: milestones.length, currentValue: milestones.length,
      unit: data.boss.unit || null, linkedProjectId: project.id,
    } }) : null;
    return { project, boss };
  });
  res.status(201).json({
    project: { id: out.project.id, name: out.project.name, milestones: milestones.length, tasks: tasks.length },
    boss: out.boss ? { id: out.boss.id, name: out.boss.name, hp: out.boss.currentValue } : null,
  });
}));

// --- media (the Library) ------------------------------------------------

router.get('/media', asyncHandler(async (req: AuthRequest, res) => {
  const items = await prisma.mediaItem.findMany({
    where: { userId: req.user!.id },
    orderBy: { createdAt: 'asc' },
    select: { id: true, title: true, type: true, status: true, metaJson: true },
  });
  res.json({
    items: items.map(i => {
      const meta = parseJson<Record<string, unknown>>(i.metaJson) ?? {};
      const details = pickDetails(meta);
      return {
        id: i.id, title: i.title, type: i.type, status: i.status,
        notes: typeof meta.notes === 'string' ? meta.notes : null,
        ...Object.fromEntries(DETAIL_KEYS.map(k => [k, details[k] ?? null])),
      };
    }),
  });
}));

// A detail may come as a number (players: 4, releaseDate: 1995); it's stored as text.
const mediaDetail = z.union([z.string(), z.number()]).transform(v => String(v).trim()).pipe(z.string().max(MAX_DETAIL)).optional().nullable();

const mediaSchema = z.object({
  items: z.array(z.object({
    title: z.string().trim().min(1).max(MAX_TITLE),
    type: z.enum(MEDIA_TYPES),
    notes: z.string().trim().max(2000).optional(),
    platform: mediaDetail, genre: mediaDetail, developer: mediaDetail, publisher: mediaDetail,
    releaseDate: mediaDetail, players: mediaDetail,
  })).min(1).max(MAX_IMPORT_ITEMS),
});

router.post('/media', asyncHandler(async (req: AuthRequest, res) => {
  const { items } = mediaSchema.parse(req.body);
  const out = await addMediaItems(prisma, req.user!.id,
    items.map(i => ({ title: i.title.replace(/\s+/g, ' '), type: i.type, notes: i.notes || undefined, ...pickDetails(i) })), 'api');
  res.status(201).json({
    added: out.added,
    skipped: out.skipped.map(s => ({ title: s.title, type: s.type })),
    updated: out.updated,
  });
}));

export default router;
