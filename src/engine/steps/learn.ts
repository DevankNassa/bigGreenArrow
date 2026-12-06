import { dayNumber } from '../daily';
import { fitEarlyLine } from '../trend';
import type { DailyWeight, IsoDate } from '../types';
import { baseKcal, kmPerStep, walkingKcal } from './burn';
import {
  BURN_PRIOR_SD_KCAL,
  DAILY_INTAKE_SD_KCAL,
  FORECAST_MIN_WEIGH_INS,
  INTAKE_PRIOR_SD_KCAL,
  KCAL_PER_KG,
  LEARN_WINDOW_DAYS,
  LOGGED_MIN_SHARE,
  MAX_BURN_OFFSET_KCAL,
  NOW_DAYS,
  PARTIAL_INTAKE_KCAL,
  SCALE_NOISE_KG,
  WALK_EFF,
} from './constants';
import { perEff } from './forecast';
import type { ActivityDay, Body, BurnModel } from './types';

/** Calories eaten that day, or null when nothing (or too little to be a whole day) was logged. Never zero. */
export function loggedKcal(day: ActivityDay): number | null {
  return day.kcal !== undefined && day.kcal >= PARTIAL_INTAKE_KCAL ? day.kcal : null;
}

export const mean = (values: readonly number[]) =>
  values.length === 0 ? 0 : values.reduce((sum, v) => sum + v, 0) / values.length;

/**
 * One sd of the energy balance read off the weight slope, in kcal a day. With
 * a weigh-in on each of n days it is 7700 · 0.7 · √(12 / n³); missed days make
 * it wider.
 */
export function slopeSdKcal(days: readonly number[]): number {
  const m = mean(days);
  const sxx = days.reduce((sum, d) => sum + (d - m) ** 2, 0);
  return sxx === 0 ? Infinity : (KCAL_PER_KG * SCALE_NOISE_KG) / Math.sqrt(sxx);
}

/** Pulls `observed` toward `prior`: how far it is trusted, and what sd is left. */
function shrink(observed: number, observedSd: number, prior: number, priorSd: number) {
  const w = priorSd ** 2 / (priorSd ** 2 + observedSd ** 2);
  return { value: prior + w * (observed - prior), sd: Math.sqrt(w) * observedSd };
}

export interface LearnInput {
  /** One weight per day, oldest first. */
  daily: readonly DailyWeight[];
  /** The trend weight now. */
  trendKg: number;
  days: readonly ActivityDay[];
  body: Body;
  today: IsoDate;
  planKcal?: number;
  /** Whether calories are read from Health at all. */
  useIntake: boolean;
}

/** Fewer logged days than this say nothing about how someone eats now. */
const MIN_RECENT_LOGS = 5;

/** Food logs count only while most of these last days have one, so stopping logging falls back to the weight. */
const STILL_LOGGING_DAYS = 14;

export type Learned =
  | { status: 'too_little'; weighIns: number; needed: number }
  | { status: 'ok'; model: BurnModel };

/** Weigh-ins inside the learning window, which is what the forecast waits for. */
export function recentWeighIns(daily: readonly DailyWeight[], today: IsoDate): DailyWeight[] {
  const from = dayNumber(today) - LEARN_WINDOW_DAYS;
  return daily.filter((d) => d.day > from);
}

/**
 * Learns how one person burns. Starts from the formula. With food logged, the
 * energy eaten and the weight's slope say what was really burned, which gives
 * a personal offset. Without logs, the slope says what must have been eaten.
 * Either way the answer is pulled toward the starting point by how noisy the
 * slope still is.
 */
export function learn({ daily, trendKg, days, body, today, planKcal, useIntake }: LearnInput): Learned {
  const recent = recentWeighIns(daily, today);
  if (recent.length < FORECAST_MIN_WEIGH_INS) {
    return { status: 'too_little', weighIns: recent.length, needed: FORECAST_MIN_WEIGH_INS };
  }

  // Today isn't over, so it never counts.
  const past = days.filter((d) => d.date < today);
  const perStep = kmPerStep(past.slice(-28), body.heightCm)!;
  const lastDays = past.filter((d) => dayNumber(d.date) >= dayNumber(today) - NOW_DAYS);
  const nowSteps = mean(lastDays.filter((d) => d.steps !== undefined).map((d) => d.steps!));

  const logged = useIntake && stillLogging(past, today) ? loggedWindow(recent, past) : null;
  const window = logged?.weights ?? recent;
  const first = window[0].date;
  const last = window[window.length - 1].date;
  const slope = fitEarlyLine(window, window.length - 1, 0)!.slopeKgPerDay;
  const slopeSd = slopeSdKcal(window.map((d) => d.day));
  const meanKg = mean(window.map((d) => d.weightKg));
  const inWindow = past.filter((d) => d.date >= first && d.date < last);
  const meanKm = mean(
    inWindow.filter((d) => d.steps !== undefined).map((d) => d.km ?? d.steps! * perStep),
  );
  const formula = perEff((e) => baseKcal(meanKg, body) + WALK_EFF[e] * walkingKcal(meanKg, meanKm));

  const base = { date: today, weightKg: trendKg, kmPerStep: perStep, weighIns: recent.length };

  if (logged) {
    const intakes = inWindow.map(loggedKcal).filter((k): k is number => k !== null);
    const burned = mean(intakes) - KCAL_PER_KG * slope;
    // The logged days stand in for the rest, so the more are missing the less sure the mean is.
    const missing = Math.max(0, 1 - intakes.length / Math.max(1, dayNumber(last) - dayNumber(first)));
    const intakeSd = DAILY_INTAKE_SD_KCAL * Math.sqrt(missing / intakes.length);
    const seen = perEff((e) => shrink(burned - formula[e], Math.hypot(slopeSd, intakeSd), 0, BURN_PRIOR_SD_KCAL).value);
    const { sd } = shrink(0, Math.hypot(slopeSd, intakeSd), 0, BURN_PRIOR_SD_KCAL);
    const recentIntakes = lastDays.map(loggedKcal).filter((k): k is number => k !== null);
    const nowKcal = mean(recentIntakes.length >= MIN_RECENT_LOGS ? recentIntakes : intakes);
    return {
      status: 'ok',
      model: {
        ...base,
        offset: perEff((e) => Math.max(-MAX_BURN_OFFSET_KCAL, Math.min(MAX_BURN_OFFSET_KCAL, seen[e]))),
        sdKcal: sd,
        now: { kcal: [nowKcal, nowKcal, nowKcal], steps: nowSteps },
        logged: true,
      },
    };
  }

  // Nothing logged: the slope says what was eaten, on the formula's scale.
  const eaten = perEff((e) => formula[e] + KCAL_PER_KG * slope);
  const prior = planKcal === undefined ? null : planKcal;
  const pulled = perEff((e) => (prior === null ? eaten[e] : shrink(eaten[e], slopeSd, prior, INTAKE_PRIOR_SD_KCAL).value));
  return {
    status: 'ok',
    model: {
      ...base,
      offset: [0, 0, 0],
      sdKcal: prior === null ? slopeSd : shrink(0, slopeSd, 0, INTAKE_PRIOR_SD_KCAL).sd,
      now: { kcal: pulled, steps: nowSteps },
      logged: false,
    },
  };
}

/** Most of the last STILL_LOGGING_DAYS have a whole day of food logged. */
export function stillLogging(past: readonly ActivityDay[], today: IsoDate): boolean {
  const from = dayNumber(today) - STILL_LOGGING_DAYS;
  const logs = past.filter((d) => dayNumber(d.date) >= from && loggedKcal(d) !== null).length;
  return logs >= LOGGED_MIN_SHARE * STILL_LOGGING_DAYS;
}

/**
 * The weigh-ins since food logging started, when there is enough of both to
 * learn from: two weeks, most days logged, and most of the usual weigh-ins.
 */
function loggedWindow(recent: readonly DailyWeight[], past: readonly ActivityDay[]): { weights: DailyWeight[] } | null {
  const from = recent[0].date;
  const last = recent[recent.length - 1].date;
  const entries = past.filter((d) => d.date >= from && d.date < last && loggedKcal(d) !== null);
  if (entries.length === 0) return null;
  const weights = recent.filter((d) => d.date >= entries[0].date);
  if (weights.length < FORECAST_MIN_WEIGH_INS) return null;
  const span = dayNumber(last) - dayNumber(entries[0].date);
  return entries.length >= LOGGED_MIN_SHARE * span ? { weights } : null;
}

/** The slope behind one inferred week: shorter is too noisy, longer hides changes. */
const INFER_DAYS = 28;
const INFER_MIN_WEIGH_INS = 10;

/**
 * What must have been eaten around `end` for the weight to move as it did, on
 * the formula's scale. Null with too few weigh-ins before then.
 */
export function inferredKcal(
  daily: readonly DailyWeight[],
  days: readonly ActivityDay[],
  body: Body,
  perStepKm: number,
  end: IsoDate,
): number | null {
  const to = dayNumber(end);
  const window = daily.filter((d) => d.day > to - INFER_DAYS && d.day <= to);
  if (window.length < INFER_MIN_WEIGH_INS) return null;
  const slope = fitEarlyLine(window, window.length - 1, 0)!.slopeKgPerDay;
  const kg = mean(window.map((d) => d.weightKg));
  const walked = days.filter((d) => dayNumber(d.date) > to - INFER_DAYS && d.date <= end && d.steps !== undefined);
  const km = mean(walked.map((d) => d.km ?? d.steps! * perStepKm));
  return Math.max(0, baseKcal(kg, body) + WALK_EFF[1] * walkingKcal(kg, km) + KCAL_PER_KG * slope);
}
