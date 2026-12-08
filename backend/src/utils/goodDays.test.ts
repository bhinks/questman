import { describe, it, expect } from 'vitest';
import { goodDays, meetsRule, OUTDOOR_PRESET, DailyPoint } from './goodDays';
import { parseOutlook, pickPlace } from '../services/forecast';

/** Consecutive days from Dec 1; each spec is [rain inches, high °F]. */
const outlook = (spec: Array<[number | null, number | null]>): DailyPoint[] =>
  spec.map(([precipIn, tempMaxF], i) => ({
    date: `2026-12-${String(i + 1).padStart(2, '0')}`, precipIn, tempMaxF, windMaxMph: 8,
  }));

const days = (g: ReturnType<typeof goodDays>) => (g.status === 'ok' ? g.days : g.status);

describe('goodDays: dry days before', () => {
  it('a rain day resets the count, so the next good day is two dry days after it', () => {
    // Dec 1-2 dry, Dec 3 rain, Dec 4-8 dry, all 65°F.
    const data = outlook([[0, 65], [0, 65], [0.5, 65], [0, 65], [0, 65], [0, 65], [0, 65], [0, 65]]);
    // From Dec 3: the 3rd is wet, the 4th and 5th follow the rain too closely, the 6th is the first.
    expect(days(goodDays(OUTDOOR_PRESET, data, '2026-12-03'))).toEqual(['2026-12-06', '2026-12-07', '2026-12-08']);
  });

  it('a trace of rain still counts as dry', () => {
    const data = outlook([[0.02, 65], [0.03, 65], [0.01, 65]]);
    expect(days(goodDays(OUTDOOR_PRESET, data, '2026-12-03'))).toEqual(['2026-12-03']);
  });

  it('needs dry on the day itself', () => {
    const data = outlook([[0, 65], [0, 65], [0.3, 65]]);
    expect(meetsRule(OUTDOOR_PRESET, data, 2)).toBe(false);
    expect(meetsRule({ ...OUTDOOR_PRESET, needsDry: false }, data, 2)).toBe(true);
  });

  it("can't count back past the start of the data", () => {
    const data = outlook([[0, 65], [0, 65]]);
    expect(meetsRule(OUTDOOR_PRESET, data, 1)).toBe(false); // only one day before it is known
  });
});

describe('goodDays: temperature', () => {
  const dry = (highs: number[]) => outlook([[0, 65], [0, 65], ...highs.map(h => [0, h] as [number, number])]);

  it('keeps highs inside the range, ends included', () => {
    const data = dry([59, 60, 75, 76]);
    expect(days(goodDays(OUTDOOR_PRESET, data, '2026-12-03'))).toEqual(['2026-12-04', '2026-12-05']);
  });

  it('either end is optional', () => {
    const data = dry([40, 90]);
    const base = { outdoor: true as const };
    expect(days(goodDays({ ...base, minTempF: 60 }, data, '2026-12-03'))).toEqual(['2026-12-04']);
    expect(days(goodDays({ ...base, maxTempF: 75 }, data, '2026-12-03'))).toEqual(['2026-12-03']);
  });
});

describe('goodDays: missing data', () => {
  it('a day without a high is not good when the rule has a temperature range', () => {
    const data = outlook([[0, 65], [0, 65], [0, null], [0, 65]]);
    expect(days(goodDays(OUTDOOR_PRESET, data, '2026-12-03'))).toEqual(['2026-12-04']);
  });

  it('an unknown rain amount breaks the dry run and the dry day', () => {
    const data = outlook([[0, 65], [null, 65], [0, 65], [0, 65], [0, 65]]);
    // Dec 2 unknown: not dry itself, and Dec 3-4 can't show two dry days before.
    expect(days(goodDays(OUTDOOR_PRESET, data, '2026-12-02'))).toEqual(['2026-12-05']);
  });

  it('no forecast at all is "unavailable", not "no good day"', () => {
    expect(goodDays(OUTDOOR_PRESET, null, '2026-12-03')).toEqual({ status: 'unavailable' });
  });

  it("a forecast that doesn't reach today is unavailable", () => {
    expect(goodDays(OUTDOOR_PRESET, outlook([[0, 65]]), '2026-12-09')).toEqual({ status: 'unavailable' });
  });

  it('parses Open-Meteo nulls as unknown, not zero', () => {
    const parsed = parseOutlook({ daily: {
      time: ['2026-12-01', '2026-12-02'],
      precipitation_sum: [0.1, null], temperature_2m_max: [null, 61], wind_speed_10m_max: [5, 6],
    } });
    expect(parsed[0]).toEqual({ date: '2026-12-01', precipIn: 0.1, tempMaxF: null, windMaxMph: 5 });
    expect(parsed[1].precipIn).toBeNull();
    expect(() => parseOutlook({ daily: {} })).toThrow();
  });
});

describe('goodDays: no location', () => {
  it('reports no-location before looking at any data', () => {
    const data = outlook([[0, 65], [0, 65], [0, 65]]);
    expect(goodDays(OUTDOOR_PRESET, data, '2026-12-03', { hasLocation: false })).toEqual({ status: 'no-location' });
  });
});

describe('goodDays: horizon', () => {
  it('looks 14 days ahead, today included, and says so when none qualify', () => {
    const data = outlook(Array.from({ length: 30 }, () => [0, 65] as [number, number]));
    const g = goodDays(OUTDOOR_PRESET, data, '2026-12-03');
    expect(g.status === 'ok' && g.days.length).toBe(14);
    expect(days(goodDays(OUTDOOR_PRESET, outlook(Array.from({ length: 20 }, () => [0, 40] as [number, number])), '2026-12-03'))).toEqual([]);
  });
});

describe('pickPlace', () => {
  const hits = [
    { name: 'Portland', admin1: 'Maine', country: 'United States', country_code: 'US', latitude: 43.66, longitude: -70.26 },
    { name: 'Portland', admin1: 'Oregon', country: 'United States', country_code: 'US', latitude: 45.52, longitude: -122.68 },
  ];
  it('takes the first match with no hint, and the region the person named otherwise', () => {
    expect(pickPlace(hits, [])?.admin1).toBe('Maine');
    expect(pickPlace(hits, ['Oregon'])?.admin1).toBe('Oregon');
    expect(pickPlace(hits, ['Texas'])).toBeNull();
  });
});
