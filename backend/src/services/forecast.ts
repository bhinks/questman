/**
 * forecast: the two-week daily outlook behind weather tasks, plus the place
 * lookup for Settings. Both talk to Open-Meteo (no API key) from the SERVER;
 * the browser never calls a weather service.
 *
 * The outlook is one call per location: daily precipitation sum, high and
 * max wind for the last PAST_DAYS days and the next GOOD_DAY_HORIZON. It is
 * cached in memory per location for OUTLOOK_TTL_MS (so at most about four
 * fetches a day per place, however many tasks or page loads ask), and a
 * failure is remembered for FAILURE_TTL_MS so a down provider isn't hammered.
 */
import type { PrismaClient } from '@prisma/client';
import { logger } from '../utils/logger';
import type { WeatherRule } from './WeatherService';
import { DailyPoint, GoodDays, GOOD_DAY_HORIZON, goodDays, localDayKey } from '../utils/goodDays';

const PAST_DAYS = 14;                       // covers the largest dry-days-before a rule allows
const OUTLOOK_TTL_MS = 6 * 60 * 60 * 1000;  // refetch a place at most every 6 hours
const FAILURE_TTL_MS = 30 * 60 * 1000;      // after a failed fetch, wait 30 minutes
const FETCH_TIMEOUT_MS = 5000;
const CACHE_MAX_ENTRIES = 64;

interface Entry { at: number; days: DailyPoint[] | null; pending?: Promise<DailyPoint[] | null> }
const cache = new Map<string, Entry>();

/** Weather doesn't change within ~1 km, so nearby coordinates share a cache entry. */
const placeKey = (lat: number, lon: number) => `${lat.toFixed(2)},${lon.toFixed(2)}`;

/** The cached outlook for a place, fetching it when stale. null = unavailable. */
export async function getOutlook(lat: number, lon: number): Promise<DailyPoint[] | null> {
  const key = placeKey(lat, lon);
  const hit = cache.get(key);
  if (hit?.pending) return hit.pending;
  if (hit && Date.now() - hit.at < (hit.days ? OUTLOOK_TTL_MS : FAILURE_TTL_MS)) return hit.days;

  const pending = fetchOutlook(lat, lon)
    .catch((err: any) => {
      logger.warn(`[forecast] outlook fetch failed: ${err?.message ?? err}`);
      return null;
    })
    .then(days => {
      if (cache.size >= CACHE_MAX_ENTRIES) cache.clear();
      cache.set(key, { at: Date.now(), days });
      return days;
    });
  cache.set(key, { at: hit?.at ?? 0, days: hit?.days ?? null, pending });
  return pending;
}

async function fetchOutlook(lat: number, lon: number): Promise<DailyPoint[]> {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', String(lat));
  url.searchParams.set('longitude', String(lon));
  url.searchParams.set('daily', 'precipitation_sum,temperature_2m_max,wind_speed_10m_max');
  url.searchParams.set('past_days', String(PAST_DAYS));
  url.searchParams.set('forecast_days', String(GOOD_DAY_HORIZON));
  url.searchParams.set('timezone', 'auto');
  url.searchParams.set('temperature_unit', 'fahrenheit');
  url.searchParams.set('wind_speed_unit', 'mph');
  url.searchParams.set('precipitation_unit', 'inch');
  return parseOutlook(await getJson(url));
}

/** Open-Meteo's daily arrays → DailyPoints. Missing values stay null (never 0). */
export function parseOutlook(json: any): DailyPoint[] {
  const d = json?.daily ?? {};
  const dates: string[] = Array.isArray(d.time) ? d.time : [];
  if (dates.length === 0) throw new Error('Open-Meteo response has no daily data');
  const at = (arr: unknown, i: number): number | null => {
    const v = Array.isArray(arr) ? arr[i] : undefined;
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  };
  return dates.map((date, i) => ({
    date,
    precipIn: at(d.precipitation_sum, i),
    tempMaxF: at(d.temperature_2m_max, i),
    windMaxMph: at(d.wind_speed_10m_max, i),
  }));
}

async function getJson(url: URL): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------
// Per user
// ---------------------------------------------------------------------

/**
 * Good days for a user's weather tasks. Returns a function so a list of
 * tasks shares one settings read and one (cached) outlook.
 */
export async function goodDaysFor(
  prisma: PrismaClient,
  userId: string,
): Promise<(rule: WeatherRule) => GoodDays> {
  const loc = await prisma.userSettings.findUnique({
    where: { userId }, select: { weatherLat: true, weatherLon: true },
  });
  const hasLocation = loc?.weatherLat != null && loc?.weatherLon != null;
  const days = hasLocation ? await getOutlook(loc!.weatherLat!, loc!.weatherLon!) : null;
  const today = localDayKey(new Date());
  return rule => goodDays(rule, days, today, { hasLocation });
}

/** Is today one of the rule's good days? (False with no location or no forecast.) */
export const isGoodToday = (g: GoodDays): boolean =>
  g.status === 'ok' && g.days[0] === localDayKey(new Date());

// ---------------------------------------------------------------------
// Place lookup (Settings)
// ---------------------------------------------------------------------

export interface Place { name: string; lat: number; lon: number }

/**
 * A town ("Portland, Oregon", "Leeds, UK") or a postal code ("45202") to a
 * named place with coordinates, via Open-Meteo's geocoder. A bare 5-digit
 * number is read as a US ZIP. Returns null when nothing matches; throws when
 * the geocoder can't be reached.
 */
export async function geocodePlace(query: string): Promise<Place | null> {
  const q = query.trim();
  if (!q) return null;
  const zip = /^\d{5}(-\d{4})?$/.test(q) ? q.slice(0, 5) : null;
  // "Portland, Oregon": search the town, then prefer the match whose region fits the rest.
  const [town, ...rest] = q.split(',').map(p => p.trim());
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.searchParams.set('name', zip ?? town);
  url.searchParams.set('count', '10');
  url.searchParams.set('language', 'en');
  if (zip) url.searchParams.set('countryCode', 'US');
  const hits = ((await getJson(url))?.results ?? []) as GeoHit[];
  const hit = pickPlace(hits, zip ? [] : rest);
  if (!hit) return null;
  return {
    name: [zip ? `${hit.name} ${zip}` : hit.name, hit.admin1, hit.country_code === 'US' ? null : hit.country]
      .filter(Boolean).join(', '),
    // ~1 km is plenty for weather, and keeps less of where someone lives.
    lat: Math.round(hit.latitude * 100) / 100,
    lon: Math.round(hit.longitude * 100) / 100,
  };
}

export interface GeoHit { name: string; admin1?: string; country?: string; country_code?: string; latitude: number; longitude: number }

/** The first hit whose region/country starts with every extra part the person typed. */
export function pickPlace(hits: GeoHit[], want: string[]): GeoHit | null {
  const parts = want.map(w => w.toLowerCase()).filter(Boolean);
  return hits.find(h => parts.every(w =>
    [h.admin1, h.country, h.country_code].some(x => x?.toLowerCase().startsWith(w)))) ?? null;
}
