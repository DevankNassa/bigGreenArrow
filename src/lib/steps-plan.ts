import type { StepsPreferences } from '@/data/preferences';
import type { IsoDate } from '@/engine';
import {
  basisAt,
  estimate,
  hasPlan,
  planBasis,
  weekLedger,
  type ActivityDay,
  type Body,
  type BurnModel,
  type Estimate,
  type Forecast,
  type WeekLedger,
} from '@/engine/steps';
import { addDays } from '@/lib/dates';

import { foodText, grouped, monthYear, spanText } from './steps-labels';

/** A day's steps and food, the way the plan and the map hold them. */
export interface PlanPoint {
  kcal: number;
  steps: number;
}

/** Whether to talk in calories: only for someone who counts them, while their food is logged. */
export function talksCalories(prefs: Pick<StepsPreferences, 'countsCalories'>, model: BurnModel): boolean {
  return prefs.countsCalories === true && model.logged;
}

/** How someone eats and walks now. */
export function nowPoint(model: BurnModel): PlanPoint {
  return { kcal: model.now.kcal[1], steps: model.now.steps };
}

/** The plan as a point, or null when there is none. */
export function planPoint(prefs: StepsPreferences, model: BurnModel, floorKcal: number): PlanPoint | null {
  if (!hasPlan(prefs, model)) return null;
  const basis = planBasis(prefs, model, floorKcal);
  return { kcal: basis.kcal[1], steps: basis.steps };
}

/** What to store to make `point` the plan. */
export function planPatch(point: PlanPoint, model: BurnModel, calories: boolean): Partial<StepsPreferences> {
  const steps = Math.round(point.steps / 100) * 100;
  return calories
    ? { stepPlan: steps, caloriePlan: Math.round(point.kcal / 10) * 10 }
    : { stepPlan: steps, foodLess: Math.round((model.now.kcal[1] - point.kcal) / 10) * 10 };
}

/** "8,000 steps a day, food as now", or "8,000 steps and 1,950 calories a day". */
export function describePoint(point: PlanPoint, model: BurnModel, calories: boolean): string {
  const steps = grouped(Math.round(point.steps / 100) * 100);
  return calories
    ? `${steps} steps and ${grouped(Math.round(point.kcal / 10) * 10)} calories a day`
    : `${steps} steps a day, ${foodText(model.now.kcal[1] - point.kcal)}`;
}

/** When the goal is reached at `point`. */
export function finishAt(model: BurnModel, body: Body, goalKg: number, point: PlanPoint): Estimate {
  return estimate(model, body, goalKg, basisAt(model, point.kcal, point.steps));
}

/** Days from the model's date, Infinity when it levels off first. */
export function finishDays(e: Estimate): number {
  return e.kind === 'reaches' ? e.days.mid : e.kind === 'reached' ? 0 : Infinity;
}

/** "Jan 2028", counted from the model's date. */
export function finishMonth(model: BurnModel, days: number): string {
  return monthYear(addDays(model.date, Math.round(days)));
}

/** "2 months sooner than now", "3 weeks later than now", or "Same as now". */
export function againstNow(days: number, nowDays: number): string {
  if (!Number.isFinite(nowDays)) return Number.isFinite(days) ? 'Gets there, unlike now' : 'Same as now';
  const diff = nowDays - days;
  if (Math.abs(diff) < 4) return 'Same as now';
  return `${spanText(diff)} ${diff > 0 ? 'sooner' : 'later'} than now`;
}

/** "5 weeks sooner", for a change from `from` to `to` days; "–" when either never gets there. */
export function soonerText(from: number, to: number): string {
  if (!Number.isFinite(from)) return Number.isFinite(to) ? 'Gets there' : 'Still short';
  if (!Number.isFinite(to)) return 'Never';
  const diff = from - to;
  if (Math.abs(diff) < 1) return 'No change';
  return `${spanText(diff)} ${diff > 0 ? 'sooner' : 'later'}`;
}

/** The steps a day to aim for: the plan, else what is walked now, rounded. */
export function dailyGoal(prefs: StepsPreferences, model: BurnModel | null): number | null {
  if (prefs.stepPlan !== undefined) return prefs.stepPlan;
  return model ? Math.round(model.now.steps / 100) * 100 : null;
}

/** How the last full week moved the finish, against the plan or, without one, against how things were going. */
export function lastWeek(forecast: Forecast, prefs: StepsPreferences, days: readonly ActivityDay[], today: IsoDate): WeekLedger | null {
  const { model, body, goalKg, basis } = forecast;
  const calories = talksCalories(prefs, model);
  return weekLedger({
    days,
    today,
    plan: { steps: dailyGoal(prefs, model) ?? undefined, kcal: calories ? prefs.caloriePlan : undefined },
    model,
    body,
    goalKg,
    basis,
  });
}
