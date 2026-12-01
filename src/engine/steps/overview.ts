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
  caloriePlan?: number;
  stepPlan?: number;
  /** Whether calories eaten are read from Health. */
  readCalories: boolean;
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
  return [s.heightCm, s.birthYear, s.sex, s.readCalories].join('|');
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
  /** The plan, when there is one and food is logged to check it against; otherwise what is eaten and walked now. */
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

  const learned = learn({
    daily: series,
    trendKg: trendKg ?? 0,
    days,
    body,
    today,
    planKcal: settings.caloriePlan,
    useIntake: settings.readCalories,
  });
  if (learned.status === 'too_little') return only(learned);

  const key = modelKey(settings);
  const fresh = isFresh(stored, key, today);
  const model = fresh ? stored.model : learned.model;
  if (model.now.steps <= 0) return only({ status: 'no_steps' });
  // Learned above the goal, but weight may have crossed it during the week.
  if (model.weightKg <= goal.targetKg) return only({ status: 'reached' });

  const floorKcal = calorieFloor(model.weightKg, body);
  const followsPlan = model.logged && settings.caloriePlan !== undefined;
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

/** The plan as a forecast basis. A plan can't sit below the floor; without a steps plan, steps stay as they are now. */
export function planBasis(s: Pick<StepsSettings, 'caloriePlan' | 'stepPlan'>, model: BurnModel, floorKcal: number): Basis {
  return basisAt(model, Math.max(s.caloriePlan ?? model.now.kcal[1], floorKcal), s.stepPlan ?? model.now.steps);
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
