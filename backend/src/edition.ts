/**
 * The Novaverse edition (QUESTMAN_EDITION=novaverse): the same app with the gift and
 * live-AI parts switched off for the whole site, hosted for many members. (Media came
 * back on 2026-12-09 as half of the Library tab.)
 *
 *   - Sign-in: Caddy's forward_auth names the member (X-Nova-User-*), and X-Edge-Proof shows the
 *     request came through Caddy. There are no Questman passwords, sessions or admins.
 *   - Routes: an ALLOWLIST. A route that isn't named below does not exist here, so a feature
 *     added to Questman later stays off until somebody adds it on purpose.
 *   - Settings: members can't store a URL for the server to fetch (calendar, health pull, Ollama).
 *
 * Unset = the normal app; nothing in this file applies.
 */
import crypto from 'crypto';
import type { IncomingHttpHeaders } from 'http';
import type { Request, Response, NextFunction } from 'express';

export const NOVAVERSE = process.env.QUESTMAN_EDITION === 'novaverse';

/** Modules that don't exist in this edition (none since Media came back for the Library). */
export const OFF_MODULES: readonly string[] = [];

const OPEN_ROUTES = [
  '/api/player', '/api/modules', '/api/habits', '/api/workouts', '/api/goals', '/api/quests',
  '/api/weather', '/api/calendar', '/api/projects', '/api/metrics', '/api/npcs', '/api/shop',
  '/api/achievements', '/api/bosses', '/api/antigoals', '/api/handler', '/api/insights',
  '/api/debrief', '/api/settings', '/api/focus', '/api/steam', '/api/sync', '/api/media',
  '/api/apikeys', '/api/v1/tasks', '/api/v1/today', '/api/v1/habits', '/api/v1/projects', '/api/v1/media', // keys are for site admins only: see siteAdminOnly
];
const CLOSED_ROUTES = [/^\/api\/settings\/./];

/** The /api/settings fields a member may write. */
export const SETTINGS_KEYS: readonly string[] = [
  'displayCut', 'displayChroma', 'displayCrt', 'weatherLat', 'weatherLon', 'weatherPlace', 'steamId', 'steamApiKey',
  'aiEnabled', 'handlerEnabled', 'aiAccessHealth', 'aiAccessSocial',
  'rrBudgetByDay', 'rrOverrunAntiGoalId', // the Library's R&R knobs
];

/** Pure: does this request reach a route that exists in the Novaverse edition? */
export function routeOpen(method: string, rawPath: string): boolean {
  // Express matches routes case-insensitively, ignores a trailing slash and decodes params: so do we.
  let path: string;
  try { path = decodeURIComponent(rawPath).toLowerCase().replace(/\/+/g, '/').replace(/\/$/, ''); } catch { return false; }
  if (path === '/health') return true;
  if (path === '/api/auth/me') return method === 'GET';
  if (CLOSED_ROUTES.some(r => r.test(path))) return false;
  return OPEN_ROUTES.some(r => path === r || path.startsWith(`${r}/`));
}

export function editionGate(req: Request, res: Response, next: NextFunction): void {
  if (!routeOpen(req.method, req.path)) { res.status(404).json({ error: 'Route not found' }); return; }
  next();
}

/** Constant-time compare that also refuses an unset secret. */
export function secretMatches(given: unknown, secret: string | undefined): boolean {
  if (typeof given !== 'string' || !secret || secret.length < 16) return false;
  const h = (s: string) => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(h(given), h(secret));
}

/** Site admins only (Novaverse's own admin role, as vouched for by Caddy). */
export function siteAdminOnly(req: Request, res: Response, next: NextFunction): void {
  const roles = String(req.headers['x-nova-user-roles'] ?? '').split(',').map(r => r.trim());
  if (edgeMember(req.headers) && roles.includes('admin')) next();
  else res.status(403).json({ error: 'Admins only' });
}

/** The member Caddy vouches for, or null. Header values are percent-encoded by Novaverse. */
export function edgeMember(headers: IncomingHttpHeaders): { id: string; name: string } | null {
  if (!secretMatches(headers['x-edge-proof'], process.env.NOVA_EDGE_SECRET)) return null;
  const id = headers['x-nova-user-id'];
  if (typeof id !== 'string' || !/^\d{1,12}$/.test(id)) return null;
  let name = String(headers['x-nova-user-name'] ?? '');
  try { name = decodeURIComponent(name); } catch { /* keep it as sent */ }
  return { id, name: name.trim().slice(0, 80) || `Player ${id}` };
}
