import { dayNumber } from '../daily';
import type { IsoDate } from '../types';
import { walkingKcal } from './burn';
import { KCAL_PER_KG, LAST_WEEKS_DAYS } from './constants';
import { mean, loggedKcal } from './learn';
import type { ActivityDay } from './types';

interface WeightOnDay {
  date: IsoDate;
  trendKg: number;
}

/** The trend weight that applied on `date`: the latest up to then, or the first one after. Null with no weigh-ins. */
export function trendKgOn(series: readonly WeightOnDay[], date: IsoDate): number | null {
  if (series.length === 0) return null;
  let at = series[0];
  for (const p of series) {
    if (p.date > date) break;
    at = p;
  }
  return at.trendKg;
}

export interface StepTotals {
  steps: number;
  km: number;
  /** Walking energy at that day's weight. Null with no weigh-ins to know it from. */
  kcal: number | null;
  /** Kilos' worth of walking energy. */
  kilos: number;
  today: number;
  /** The last seven days, today included. */
  week: number;
  bestDay: number;
  /** Days with at least this many steps. */
  daysAtLeast: (steps: number) => number;
  /** Whether Health has returned any steps at all. */
  any: boolean;
}

/** Everything walked from `startDate` on (the day Labs was turned on, unless edited). */
export function stepTotals(
  days: readonly ActivityDay[],
  startDate: IsoDate,
  today: IsoDate,
  series: readonly WeightOnDay[],
  perStepKm: number | null,
): StepTotals {
  const counted = days.filter((d) => d.date >= startDate && d.date <= today);
  let steps = 0;
  let km = 0;
  let kcal = 0;
  // Days and trend are both in order, so walk along the trend with them.
  let at = 0;
  for (const d of counted) {
    while (at + 1 < series.length && series[at + 1].date <= d.date) at++;
    const dayKm = d.km ?? (d.steps ?? 0) * (perStepKm ?? 0);
    steps += d.steps ?? 0;
    km += dayKm;
    kcal += walkingKcal(series[at]?.trendKg ?? 0, dayKm);
  }
  const stepsOn = (d: ActivityDay | undefined) => d?.steps ?? 0;
  return {
    steps,
    km,
    kcal: series.length === 0 ? null : kcal,
    kilos: kcal / KCAL_PER_KG,
    today: stepsOn(days.find((d) => d.date === today)),
    week: days
      .filter((d) => d.date <= today && dayNumber(d.date) > dayNumber(today) - 7)
      .reduce((sum, d) => sum + stepsOn(d), 0),
    bestDay: Math.max(0, ...counted.map(stepsOn)),
    daysAtLeast: (n) => counted.filter((d) => stepsOn(d) >= n).length,
    any: days.some((d) => stepsOn(d) > 0),
  };
}

export interface Plates {
  /** One plate per kilo between the starting trend weight and the goal. */
  total: number;
  /** Filled by walking energy, in plates. */
  filled: number;
}

/** Null when there was nothing to lose at the start. */
export function plates(startKg: number | null, goalKg: number, kilosWalked: number): Plates | null {
  if (startKg === null || startKg <= goalKg) return null;
  const total = Math.max(1, Math.round(startKg - goalKg));
  return { total, filled: Math.min(total, kilosWalked) };
}

/** Average calories and steps of the last two full weeks; `kcal` null with too few days logged. */
export function lastTwoWeeks(days: readonly ActivityDay[], today: IsoDate): { kcal: number | null; steps: number | null } {
  const from = dayNumber(today) - LAST_WEEKS_DAYS;
  const recent = days.filter((d) => d.date < today && dayNumber(d.date) >= from);
  const kcal = recent.map(loggedKcal).filter((k): k is number => k !== null);
  const steps = recent.filter((d) => d.steps !== undefined).map((d) => d.steps!);
  return {
    kcal: kcal.length >= MIN_LOGGED_DAYS * 2 ? mean(kcal) : null,
    steps: steps.length >= MIN_LOGGED_DAYS ? mean(steps) : null,
  };
}

/** What a week of real days averaged out to, for the map's trail. */
export interface WeekPoint {
  /** Last day of the week. */
  end: IsoDate;
  kcal: number;
  steps: number;
}

/** Days with food logged that make a week's average worth showing. */
const MIN_LOGGED_DAYS = 3;

/**
 * Weekly averages of the last `weeks` full weeks, oldest first, ending
 * yesterday. A week's calories are its logged days; weeks with too few are
 * left out, unless `inferKcal` can say what was eaten instead.
 */
export function weeklyPoints(
  days: readonly ActivityDay[],
  today: IsoDate,
  weeks: number,
  inferKcal?: (end: IsoDate) => number | null,
): WeekPoint[] {
  const out: WeekPoint[] = [];
  const now = dayNumber(today);
  for (let w = weeks; w >= 1; w--) {
    const from = now - w * 7;
    const week = days.filter((d) => dayNumber(d.date) >= from && dayNumber(d.date) < from + 7);
    const steps = week.filter((d) => d.steps !== undefined).map((d) => d.steps!);
    if (steps.length < MIN_LOGGED_DAYS) continue;
    const end = week[week.length - 1].date;
    const logged = week.map(loggedKcal).filter((k): k is number => k !== null);
    const kcal = inferKcal ? inferKcal(end) : logged.length >= MIN_LOGGED_DAYS ? mean(logged) : null;
    if (kcal !== null) out.push({ end, kcal, steps: mean(steps) });
  }
  return out;
}
