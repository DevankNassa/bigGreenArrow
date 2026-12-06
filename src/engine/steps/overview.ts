import { dayNumber } from '../daily';
import type { Goal, IsoDate, TrendPoint } from '../types';
import { ageInYear, calorieFloor, kmPerStep } from './burn';
import { RELEARN_DAYS } from './constants';
import { basisAt, estimate, type Estimate, type Range } from './forecast';
import { learn } from './learn';
import { plates, stepTotals, trendKgOn, type Plates, type StepTotals } from './totals';
import type { ActivityDay, Basis, Body, BurnModel, Sex } from './types';

/** The person's own settings behind the Steps screens. */
export interface StepsSettings {
  /** Steps count from this day. */
  startDate: IsoDate;
  /** Calories a day, for someone who counts them. Used only while food is logged. */
  caloriePlan?: number;
  stepPlan?: number;
  /** Calories a day less than now (negative is more), for a plan without counting. */
  foodLess?: number;
  /** Answered "Yes, an app logs my food". Only then are calories eaten read from Health. */
  countsCalories?: boolean;
  heightCm?: number;
  birthYear?: number;
  sex?: Sex;
  country?: string;
}

/** A learned model together with the settings it was learned under. */
export interface StoredModel {
  key: string;
  model: BurnModel;
}

/** Changing any of these makes a stored model meaningless, so it is learned again at once. */
export function modelKey(s: StepsSettings): string {
  return [s.heightCm, s.birthYear, s.sex, s.countsCalories === true].join('|');
}

/** Whether a stored model may still be shown: under the same settings, and less than a week old. */
export function isFresh(stored: StoredModel | undefined, key: string, today: IsoDate): stored is StoredModel {
  if (!stored || stored.key !== key) return false;
  const age = dayNumber(today) - dayNumber(stored.model.date);
  return age >= 0 && age < RELEARN_DAYS;
}

export interface Forecast {
  status: 'ok';
  body: Body;
  model: BurnModel;
  goalKg: number;
  /** The plan when there is one, otherwise what is eaten and walked now. */
  basis: Basis;
  basisKind: 'plan' | 'now';
  /** Counted from `model.date`; see `remaining`. */
  estimate: Extract<Estimate, { kind: 'reaches' | 'levels_off' }>;
  /**
   * With a plan basis: where the last four weeks lead instead, when that is
   * clearly later than the plan or never arrives.
   */
  drift: Estimate | null;
  floorKcal: number;
  /** Days since the model was learned. */
  elapsedDays: number;
}

export type ForecastState =
  | Forecast
  /** Gaining, maintaining, or no goal weight. */
  | { status: 'no_goal' }
  /** Height, birth year or sex missing. */
  | { status: 'no_profile' }
  | { status: 'too_little'; weighIns: number; needed: number }
  /** Enough weigh-ins, but no steps in the last two weeks. */
  | { status: 'no_steps' }
  | { status: 'reached' };

export interface StepsOverview {
  totals: StepTotals;
  /** Trend weight when counting started. */
  startKg: number | null;
  /** Only for a weight-loss goal. */
  plates: Plates | null;
  forecast: ForecastState;
  /** Set when a newly learned model should be stored for the coming week. */
  toStore: StoredModel | null;
}

export interface OverviewInput {
  today: IsoDate;
  goal: Goal;
  /** The trend, from `analyze`. */
  series: readonly TrendPoint[];
  days: readonly ActivityDay[];
  settings: StepsSettings;
  stored?: StoredModel;
}

/** A clearly later finish than the plan's, worth pointing out. */
const DRIFT_RATIO = 1.3;

/** The body behind the burn formula, once the person has entered all of it. */
export function bodyOf(s: StepsSettings, today: IsoDate): Body | null {
  if (s.heightCm === undefined || s.birthYear === undefined || s.sex === undefined) return null;
  return { heightCm: s.heightCm, ageYears: ageInYear(s.birthYear, today), sex: s.sex };
}

/** Everything the Steps screens show. Pure: `today` is passed in. */
export function stepsOverview(input: OverviewInput): StepsOverview {
  const { today, goal, series, days, settings } = input;
  const perStep = kmPerStep(days.filter((d) => d.date < today).slice(-28), settings.heightCm);
  const totals = stepTotals(days, settings.startDate, today, series, perStep);
  const startKg = trendKgOn(series, settings.startDate);
  const { forecast, toStore } = forecastState(input);
  return {
    totals,
    startKg,
    plates:
      goal.type === 'lose' && goal.targetKg !== undefined ? plates(startKg, goal.targetKg, totals.kilos) : null,
    forecast,
    toStore,
  };
}

function forecastState(input: OverviewInput): Pick<StepsOverview, 'forecast' | 'toStore'> {
  const { today, goal, series, days, settings, stored } = input;
  const only = (forecast: ForecastState) => ({ forecast, toStore: null });

  if (goal.type !== 'lose' || goal.targetKg === undefined) return only({ status: 'no_goal' });
  const trendKg = series[series.length - 1]?.trendKg;
  if (trendKg !== undefined && trendKg <= goal.targetKg) return only({ status: 'reached' });
  const body = bodyOf(settings, today);
  if (!body) return only({ status: 'no_profile' });

  const counts = settings.countsCalories === true;
  const learned = learn({
    daily: series,
    trendKg: trendKg ?? 0,
    days,
    body,
    today,
    planKcal: counts ? settings.caloriePlan : undefined,
    useIntake: counts,
  });
  if (learned.status === 'too_little') return only(learned);

  const key = modelKey(settings);
  const fresh = isFresh(stored, key, today);
  const model = fresh ? stored.model : learned.model;
  if (model.now.steps <= 0) return only({ status: 'no_steps' });
  // Learned above the goal, but weight may have crossed it during the week.
  if (model.weightKg <= goal.targetKg) return only({ status: 'reached' });

  const floorKcal = calorieFloor(model.weightKg, body);
  const followsPlan = hasPlan(settings, model);
  const basis = followsPlan ? planBasis(settings, model, floorKcal) : model.now;
  const result = estimate(model, body, goal.targetKg, basis);
  if (result.kind === 'reached') return only({ status: 'reached' });

  return {
    forecast: {
      status: 'ok',
      body,
      model,
      goalKg: goal.targetKg,
      basis,
      basisKind: followsPlan ? 'plan' : 'now',
      estimate: result,
      drift: followsPlan ? drift(result, estimate(model, body, goal.targetKg, model.now)) : null,
      floorKcal,
      elapsedDays: dayNumber(today) - dayNumber(model.date),
    },
    toStore: fresh ? null : { key, model },
  };
}

type PlanSettings = Pick<StepsSettings, 'caloriePlan' | 'stepPlan' | 'foodLess' | 'countsCalories'>;

/** A calorie plan counts only while food is logged; otherwise food is planned against what is eaten now. */
export function followsCaloriePlan(s: PlanSettings, model: BurnModel): boolean {
  return s.countsCalories === true && model.logged && s.caloriePlan !== undefined;
}

/** Whether any of the plan differs from carrying on as now. */
export function hasPlan(s: PlanSettings, model: BurnModel): boolean {
  return s.stepPlan !== undefined || followsCaloriePlan(s, model) || (s.foodLess ?? 0) !== 0;
}

/**
 * The plan as a forecast basis. Without a steps plan, steps stay as they are
 * now. Food is the calorie plan while it is logged, otherwise what is eaten now
 * less `foodLess`. A plan never goes below the floor, though eating that little
 * already is left as it is.
 */
export function planBasis(s: PlanSettings, model: BurnModel, floorKcal: number): Basis {
  const steps = s.stepPlan ?? model.now.steps;
  const now = model.now.kcal[1];
  const planned = followsCaloriePlan(s, model) ? s.caloriePlan! : now - (s.foodLess ?? 0);
  return basisAt(model, Math.max(planned, Math.min(floorKcal, now)), steps);
}

function drift(plan: Estimate, now: Estimate): Estimate | null {
  if (plan.kind !== 'reaches') return null;
  if (now.kind === 'levels_off') return now;
  return now.kind === 'reaches' && now.days.mid > plan.days.mid * DRIFT_RATIO ? now : null;
}

/** What is left of a range measured from the model's date, as days go by. */
export function remaining(range: Range, elapsed: number): Range {
  const left = (n: number) => Math.max(0, n - elapsed);
  return { lo: left(range.lo), mid: left(range.mid), hi: left(range.hi) };
}
