import { dayNumber } from '../daily';
import type { ActivityDay, Body, BurnModel } from '../steps';
import { baseKcal, walkingKcal } from '../steps';
import type { Goal, TrendPoint } from '../types';
import { addDays, loseGoal, noise } from './weigh-ins';

/** The design's sample person: 96 kg to 78 kg, at 93.2 kg now. Height, age and sex are made up. */
export const sampleBody: Body = { heightCm: 180, ageYears: 40, sex: 'male' };
export const SAMPLE_KM_PER_STEP = 1 / 1400;
export const sampleGoal: Goal = { ...loseGoal, targetKg: 78 };
export const TODAY = '2026-12-01';

export const sampleModel: BurnModel = {
  date: TODAY,
  weightKg: 93.2,
  kmPerStep: SAMPLE_KM_PER_STEP,
  offset: [0, 0, 0],
  sdKcal: 0,
  now: { kcal: [2120, 2120, 2120], steps: 6100 },
  logged: true,
  weighIns: 42,
};

/** Day-by-day: weight moved by each day's balance. `truthOffset` is real burn above the formula. */
export function simulate(opts: {
  start: string;
  days: number;
  fromKg: number;
  kcal: (i: number) => number;
  steps: (i: number) => number;
  body?: Body;
  truthOffset?: number;
  eff?: number;
  noiseKg?: number;
}): { series: TrendPoint[]; days: ActivityDay[] } {
  const { start, days, fromKg, kcal, steps, body = sampleBody, truthOffset = 0, eff = 0.86, noiseKg = 0 } = opts;
  const series: TrendPoint[] = [];
  const activity: ActivityDay[] = [];
  let kg = fromKg;
  for (let i = 0; i < days; i++) {
    const date = addDays(start, i);
    const km = steps(i) * SAMPLE_KM_PER_STEP;
    series.push({ date, day: dayNumber(date), weightKg: kg + noise(i, noiseKg), trendKg: kg });
    activity.push({ date, steps: steps(i), km, kcal: kcal(i) });
    kg += (kcal(i) - (baseKcal(kg, body) + truthOffset + eff * walkingKcal(kg, km))) / 7700;
  }
  return { series, days: activity };
}
