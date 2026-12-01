import { burnLine, type BurnLine } from './burn';
import { DAYS_PER_MONTH, KCAL_PER_KG, MAX_FORECAST_DAYS, MAX_SUGGESTED_STEPS, REACH_MONTHS, WALK_EFF } from './constants';
import type { Basis, Body, BurnModel, PerEff } from './types';

/*
 * With burn a straight line in weight (a · kg + b) and a steady intake I,
 * weight follows dW/dt = (I − a·W − b) / 7700: it decays toward the weight
 * where intake and burn balance.
 */

/** Where weight levels off when eating `kcal` a day. */
export function levelOffKg(kcal: number, line: BurnLine): number {
  return (kcal - line.b) / line.a;
}

/** Days from `fromKg` down to `goalKg`; 0 when already there, Infinity when weight levels off first. */
export function daysToGoal(fromKg: number, goalKg: number, kcal: number, line: BurnLine): number {
  if (fromKg <= goalKg) return 0;
  const end = levelOffKg(kcal, line);
  if (end >= goalKg) return Infinity;
  return (KCAL_PER_KG / line.a) * Math.log((fromKg - end) / (goalKg - end));
}

/** Weight after `days` of eating `kcal` a day. */
export function weightAfter(fromKg: number, days: number, kcal: number, line: BurnLine): number {
  const end = levelOffKg(kcal, line);
  return end + (fromKg - end) * Math.exp((-line.a * days) / KCAL_PER_KG);
}

/** Calories a day that reach the goal in exactly `days`; with Infinity, the most that still gets there. */
export function kcalToReach(fromKg: number, goalKg: number, days: number, line: BurnLine): number {
  if (days === Infinity) return goalKg * line.a + line.b;
  const q = Math.exp((line.a * days) / KCAL_PER_KG);
  return (line.a * (q * goalKg - fromKg)) / (q - 1) + line.b;
}

/** Steps a day that reach the goal in `days` at `kcal`, or null if no sane number does. */
export function stepsToReach(
  fromKg: number,
  goalKg: number,
  days: number,
  kcal: number,
  lineAt: (steps: number) => BurnLine,
): number | null {
  const reaches = (steps: number) => daysToGoal(fromKg, goalKg, kcal, lineAt(steps)) <= days;
  if (!reaches(MAX_SUGGESTED_STEPS)) return null;
  let lo = 0;
  let hi = MAX_SUGGESTED_STEPS;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (reaches(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** The burn line for one person at `steps` a day. `effIndex` picks from WALK_EFF. */
export function modelLine(model: BurnModel, body: Body, steps: number, effIndex: 0 | 1 | 2 = 1, extraOffset = 0): BurnLine {
  return burnLine(body, steps, model.kmPerStep, WALK_EFF[effIndex], model.offset[effIndex] + extraOffset);
}

export interface Range {
  lo: number;
  mid: number;
  /** Infinity when the slow end never gets there. */
  hi: number;
}

export type Estimate =
  | { kind: 'reached' }
  | {
      kind: 'reaches';
      /** Days from the model's date. */
      days: Range;
      steps: Range;
    }
  | { kind: 'levels_off'; levelOffKg: number; shortKg: number };

/**
 * When the goal is reached at `basis`, as a range: how much of the walking
 * counts (WALK_EFF) together with what hasn't been learned yet (`sdKcal`).
 */
export function estimate(model: BurnModel, body: Body, goalKg: number, basis: Basis): Estimate {
  if (model.weightKg <= goalKg) return { kind: 'reached' };
  const daysAt = (eff: 0 | 1 | 2, extra = 0) =>
    daysToGoal(model.weightKg, goalKg, basis.kcal[eff], modelLine(model, body, basis.steps, eff, extra));

  const mid = daysAt(1);
  if (mid > MAX_FORECAST_DAYS) {
    // Getting there only after MAX_FORECAST_DAYS counts as levelling off too: at the weight it has by then.
    const line = modelLine(model, body, basis.steps);
    const end = levelOffKg(basis.kcal[1], line);
    const at = end >= goalKg ? end : weightAfter(model.weightKg, MAX_FORECAST_DAYS, basis.kcal[1], line);
    return { kind: 'levels_off', levelOffKg: at, shortKg: at - goalKg };
  }

  const lo = Math.max(1, mid - Math.hypot(mid - daysAt(0), mid - daysAt(1, model.sdKcal)));
  const slow = Math.hypot(daysAt(2) - mid, daysAt(1, -model.sdKcal) - mid);
  const hi = mid + slow > MAX_FORECAST_DAYS ? Infinity : mid + slow;
  return {
    kind: 'reaches',
    days: { lo, mid, hi },
    steps: { lo: lo * basis.steps, mid: mid * basis.steps, hi: hi * basis.steps },
  };
}

/** Whether weight that levels off does so below today's, rather than holding or rising. */
export function losing(e: { levelOffKg: number }, model: BurnModel): boolean {
  return e.levelOffKg < model.weightKg - 0.5;
}

/** Weight `days` after the model's date at `basis`, with the same range as the estimate. */
export function pathAt(model: BurnModel, body: Body, basis: Basis, days: number): Range {
  const at = (eff: 0 | 1 | 2, extra = 0) =>
    weightAfter(model.weightKg, days, basis.kcal[eff], modelLine(model, body, basis.steps, eff, extra));
  const mid = at(1);
  return {
    lo: mid - Math.hypot(mid - at(0), mid - at(1, model.sdKcal)),
    mid,
    hi: mid + Math.hypot(at(2) - mid, at(1, -model.sdKcal) - mid),
  };
}

/** How many days a one-off `extraKcal` moves the finish (positive is later). Null when the goal isn't reached. */
export function shiftDays(model: BurnModel, body: Body, goalKg: number, basis: Basis, extraKcal: number): number | null {
  const line = modelLine(model, body, basis.steps);
  const at = (kg: number) => daysToGoal(kg, goalKg, basis.kcal[1], line);
  const now = at(model.weightKg);
  if (now > MAX_FORECAST_DAYS) return null;
  return at(model.weightKg + extraKcal / KCAL_PER_KG) - now;
}

/** The same calories whichever way the walking counts, e.g. for a plan. */
export function steadyBasis(kcal: number, steps: number): Basis {
  return { kcal: [kcal, kcal, kcal], steps };
}

/**
 * A basis at any calories and steps. Calories inferred from the weight slope
 * depend on how much walking counts, so a point elsewhere on that scale does too.
 */
export function basisAt(model: BurnModel, kcal: number, steps: number): Basis {
  return { kcal: perEff((e) => kcal + model.now.kcal[e] - model.now.kcal[1]), steps };
}

/** What would reach a goal that is out of reach, in about REACH_MONTHS. Never below `floorKcal`. */
export interface ReachOptions {
  /** Null when eating less alone would go below the floor. */
  eat: { kcal: number; less: number } | null;
  /** Null when walking more alone would take too many steps. */
  walk: { steps: number; more: number } | null;
  /** At the floor, the steps that do it; only when neither works alone. */
  both: { kcal: number; steps: number } | null;
}

export function reachOptions(model: BurnModel, body: Body, goalKg: number, basis: Basis, floorKcal: number): ReachOptions {
  const days = REACH_MONTHS * DAYS_PER_MONTH;
  const kcal = basis.kcal[1];
  const lineAt = (steps: number) => modelLine(model, body, steps);
  const round = (n: number, to: number) => Math.round(n / to) * to;

  const wanted = round(kcalToReach(model.weightKg, goalKg, days, lineAt(basis.steps)), 10);
  const eat = wanted >= floorKcal && wanted < kcal ? { kcal: wanted, less: round(kcal - wanted, 10) } : null;

  const stepsAt = (k: number) => {
    const s = stepsToReach(model.weightKg, goalKg, days, k, lineAt);
    return s === null ? null : Math.ceil(s / 100) * 100;
  };
  const s = stepsAt(kcal);
  const walk = s !== null && s > basis.steps ? { steps: s, more: round(s - basis.steps, 100) } : null;

  const atFloor = eat || walk || floorKcal >= kcal ? null : stepsAt(floorKcal);
  const both = atFloor === null ? null : { kcal: floorKcal, steps: Math.max(atFloor, round(basis.steps, 100)) };
  return { eat, walk, both };
}

export function perEff(fn: (eff: 0 | 1 | 2) => number): PerEff {
  return [fn(0), fn(1), fn(2)];
}
