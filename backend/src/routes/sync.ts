/**
 * /api/sync: the once-a-day plan (Novaverse edition only).
 *
 * This server never calls an AI. Early each morning hq asks for the opted-in members' candidate
 * tasks (GET /plan), thinks about them there, and sends back a pick for the day plus a short
 * comment on how it's going (POST /plan). If hq never calls, the normal rules pick the day.
 *
 * Opted in = the member's own aiEnabled switch, with health and social tasks left out unless
 * they allowed those too. Members who haven't finished anything in a week are skipped.
 * The model picks and words tasks; XP, difficulty and everything else stay with the server.
 */
import express from 'express';
import { z } from 'zod';
import { prisma } from '../server';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { secretMatches } from '../edition';
import { QuestEngine, planKey } from '../services/QuestEngine';
import { AiSettings, getAiSettings } from '../services/llm';
import { asPersona, personaSystem } from '../services/handler';
import { daysAgoLocal, startOfLocalDay } from '../utils/dates';
import { logger } from '../utils/logger';

const router = express.Router();
let _engine: QuestEngine | null = null;
const engine = () => (_engine ??= new QuestEngine(prisma));

router.use((req, _res, next) => {
  const key = (req.headers.authorization ?? '').replace(/^Bearer /, '');
  next(secretMatches(key, process.env.QUESTMAN_SYNC_KEY) ? undefined : new AppError('Bad key', 401));
});

const moduleAllowed = (key: string, ai: AiSettings) =>
  key === 'vitals' || key === 'fitness' ? ai.aiAccessHealth : key === 'social' ? ai.aiAccessSocial : true;

router.get('/plan', asyncHandler(async (_req, res) => {
  const today = startOfLocalDay();
  const weekAgo = daysAgoLocal(7);
  const users = await prisma.user.findMany({
    where: {
      settings: { is: { aiEnabled: true } },
      OR: [
        { createdAt: { gte: weekAgo } },
        { questCompletions: { some: { completedAt: { gte: weekAgo } } } },
        { habitCompletions: { some: { completedOn: { gte: weekAgo } } } },
      ],
    },
    select: { id: true },
  });
  const members = [];
  for (const { id } of users) {
    const rolled = await prisma.dailyQuestRun.findUnique({
      where: { userId_runDate: { userId: id, runDate: today } }, select: { id: true },
    });
    const noted = await prisma.handlerMessage.findFirst({
      where: { userId: id, kind: 'daily_rundown', createdAt: { gte: today } }, select: { id: true },
    });
    if (noted) continue; // already done today: a second run must not cost another AI call
    const ai = await getAiSettings(prisma, id);
    const candidates = rolled ? [] : (await engine().buildCandidates(id, today))
      .filter(c => engine().candidateAllowedForAi(c, ai));
    const [profile, recent] = await Promise.all([
      prisma.playerProfile.findUnique({ where: { userId: id }, select: { level: true, currentStreak: true } }),
      prisma.quest.findMany({
        where: { userId: id, questDate: { gte: weekAgo, lt: today } },
        select: { title: true, description: true, status: true, questDate: true, module: { select: { key: true } } },
        orderBy: { questDate: 'desc' }, take: 60,
      }),
    ]);
    members.push({
      id,
      voice: personaSystem(asPersona(ai.handlerPersona)),
      level: profile?.level ?? 1,
      streak: profile?.currentStreak ?? 0,
      candidates: candidates.map(c => ({
        key: planKey(c), task: c.baseTitle, area: c.moduleKey, difficulty: c.difficulty,
        minutes: c.estMinutes, mustDo: c.mustDo, context: c.context, bestWindow: c.bestWindow,
      })),
      lastWeek: recent.filter(q => moduleAllowed(q.module.key, ai)).map(q => ({
        day: q.questDate.toLocaleDateString('en-US', { weekday: 'short' }),
        task: q.description || q.title, status: q.status,
      })),
    });
  }
  res.json({
    date: today.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }),
    members,
  });
}));

const planSchema = z.object({
  members: z.array(z.object({
    id: z.string().max(60),
    quests: z.array(z.object({
      key: z.string().max(300),
      title: z.string().trim().min(1).transform(s => s.slice(0, 60)),
      description: z.string().trim().min(1).transform(s => s.slice(0, 200)),
      emoji: z.string().transform(s => s.slice(0, 8)).default(''),
    })).max(12).default([]),
    note: z.string().trim().transform(s => s.slice(0, 600)).default(''),
  })).max(500),
});

router.post('/plan', asyncHandler(async (req, res) => {
  const { members } = planSchema.parse(req.body);
  const today = startOfLocalDay();
  let planned = 0, notes = 0;
  for (const m of members) {
    try {
      const ai = await getAiSettings(prisma, m.id);
      if (!ai.aiEnabled) continue; // also covers unknown ids and anyone who switched it off since
      if (m.quests.length > 0 && (await engine().ensureToday(m.id, m.quests)).generated) planned++;
      const already = await prisma.handlerMessage.findFirst({
        where: { userId: m.id, kind: 'daily_rundown', createdAt: { gte: today } }, select: { id: true },
      });
      if (!m.note || already) continue;
      const msg = await prisma.handlerMessage.create({
        data: { userId: m.id, kind: 'daily_rundown', text: m.note, persona: asPersona(ai.handlerPersona), refType: 'dailyQuestRun' },
      });
      (globalThis as any).wsService?.broadcastGameEvent?.(m.id, 'handler-message', { id: msg.id, kind: msg.kind, text: m.note });
      notes++;
    } catch (err: any) {
      logger.warn(`[sync] plan failed for ${m.id}: ${err?.message ?? err}`);
    }
  }
  res.json({ planned, notes });
}));

export default router;
