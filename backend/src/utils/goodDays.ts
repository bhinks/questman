/**
 * goodDays: which of the next two weeks suit a task's weather condition.
 *
 * Brent's yard jobs (2026-12-08) carry a condition instead of a date: "a dry
 * day, no rain for the previous couple of days, highs in the 60s". Given the
 * daily outlook (past days + the next 14) this answers, day by day, whether
 * the condition holds. Pure, so the rule is tested without the network.
 *
 * Missing data never counts as good: a day whose rain or high the forecast
 * doesn't give (or whose earlier days it doesn't give, for dry-days-before)
 * is skipped rather than guessed. Weather tasks keep their due date as a
 * backstop, so a gap in the data delays a job, it never loses it.
 */
import type { WeatherRule } from '../services/WeatherService';

/** A day with at most this much rain or snow (inches) counts as dry: a trace, about 1 mm. */
export const DRY_THRESHOLD_IN = 0.04;

/** How many days ahead the good-day list looks, today included. */
export const GOOD_DAY_HORIZON = 14;

/** Brent's rule for winter yard work, set in one tap as the "Outdoor" preset. */
export const OUTDOOR_PRESET: WeatherRule = {
  outdoor: true, needsDry: true, dryDaysRequired: 2, minTempF: 60, maxTempF: 75,
};

/** One day of the outlook, US units. null = the forecast doesn't say. */
export interface DailyPoint {
  date: string;              // "YYYY-MM-DD", the location's local day
  precipIn: number | null;   // precipitation sum
  tempMaxF: number | null;   // daily high
  windMaxMph: number | null; // daily max wind
}

export type GoodDays =
  | { status: 'no-location' }           // no place set in Settings: nothing weather-related runs
  | { status: 'unavailable' }           // the forecast couldn't be fetched just now
  | { status: 'ok'; days: string[] };   // qualifying days, soonest first (may be empty)

const isDry = (p: DailyPoint | undefined): boolean =>
  p !== undefined && p.precipIn !== null && p.precipIn <= DRY_THRESHOLD_IN;

/**
 * Does day `i` of `days` (sorted, consecutive) meet the rule?
 * Every check the rule asks for must be answerable from the data.
 */
export function meetsRule(rule: WeatherRule, days: DailyPoint[], i: number): boolean {
  const day = days[i];
  if (!day) return false;

  if (rule.needsDry && !isDry(day)) return false;
  if (rule.maxRainTodayIn !== undefined && (day.precipIn === null || day.precipIn > rule.maxRainTodayIn)) return false;

  // Dry days before: each of the N days right before this one stayed dry.
  // Walking back past the start of the data means we can't tell, so no.
  for (let back = 1; back <= (rule.dryDaysRequired ?? 0); back++) {
    if (!isDry(days[i - back])) return false;
  }

  if (rule.minTempF !== undefined || rule.maxTempF !== undefined) {
    if (day.tempMaxF === null) return false;
    if (rule.minTempF !== undefined && day.tempMaxF < rule.minTempF) return false;
    if (rule.maxTempF !== undefined && day.tempMaxF > rule.maxTempF) return false;
  }

  if (rule.maxWindMph !== undefined && (day.windMaxMph === null || day.windMaxMph > rule.maxWindMph)) return false;
  return true;
}

/**
 * The good days from `today` through the horizon.
 * `days` null with a location means the forecast is unavailable.
 */
export function goodDays(
  rule: WeatherRule,
  days: DailyPoint[] | null,
  today: string,
  opts: { hasLocation: boolean; horizon?: number } = { hasLocation: true },
): GoodDays {
  if (!opts.hasLocation) return { status: 'no-location' };
  if (!days) return { status: 'unavailable' };
  const horizon = opts.horizon ?? GOOD_DAY_HORIZON;
  const start = days.findIndex(d => d.date === today);
  if (start < 0) return { status: 'unavailable' };
  const out: string[] = [];
  for (let i = start; i < days.length && i < start + horizon; i++) {
    if (meetsRule(rule, days, i)) out.push(days[i].date);
  }
  return { status: 'ok', days: out };
}

/** "YYYY-MM-DD" for a Date, in the server's local time (the app's day). */
export function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
