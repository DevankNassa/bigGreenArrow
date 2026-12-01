import { dayNumber } from '../daily';
import type { IsoDate } from '../types';
import { walkingKcal } from './burn';
import { WALK_EFF, WALK_IN_STEPS } from './constants';
import { shiftDays } from './forecast';
import { loggedKcal } from './learn';
import type { ActivityDay, Basis, Body, BurnModel } from './types';

/** One reason the estimate moved: how far from plan, and what that did to the finish. */
export interface LedgerLine {
  /** Over plan is positive, under is negative. Calories or steps. */
  over: number;
  /** Days that had something to count. */
  days: number;
  /** What it did to the finish date; positive is later. */
  shiftDays: number;
  /** The same, as steps left to the goal. */
  shiftSteps: number;
}

export interface WeekLedger {
  /** The seven full days up to yesterday. */
  from: IsoDate;
  to: IsoDate;
  /** Null without a plan, or with nothing logged. */
  food: LedgerLine | null;
  steps: LedgerLine | null;
  netDays: number;
  netSteps: number;
  /** Days of WALK_IN_STEPS extra a day that would walk off the calories over plan; null when there are none. */
  walkIn: { lo: number; hi: number } | null;
}

/**
 * Why the estimate moved in the last week, against the plan. This explains a
 * change the trend weight has already made; it is never added on top of the
 * estimate.
 */
export function weekLedger(input: {
  days: readonly ActivityDay[];
  today: IsoDate;
  plan: { kcal?: number; steps?: number };
  model: BurnModel;
  body: Body;
  goalKg: number;
  basis: Basis;
}): WeekLedger | null {
  const { days, today, plan, model, body, goalKg, basis } = input;
  const now = dayNumber(today);
  const week = days.filter((d) => dayNumber(d.date) >= now - 7 && dayNumber(d.date) < now);
  if (week.length === 0) return null;

  const line = (over: number, count: number, extraKcal: number): LedgerLine | null => {
    const shift = shiftDays(model, body, goalKg, basis, extraKcal);
    return shift === null ? null : { over, days: count, shiftDays: shift, shiftSteps: shift * basis.steps };
  };

  const eaten = week.map(loggedKcal).filter((k): k is number => k !== null);
  const overKcal = eaten.reduce((sum, k) => sum + k - (plan.kcal ?? 0), 0);
  const food = plan.kcal !== undefined && eaten.length > 0 ? line(overKcal, eaten.length, overKcal) : null;

  const walked = week.filter((d) => d.steps !== undefined).map((d) => d.steps!);
  const overSteps = walked.reduce((sum, s) => sum + s - (plan.steps ?? 0), 0);
  const stepKcal = walkingKcal(model.weightKg, model.kmPerStep);
  const steps =
    plan.steps !== undefined && walked.length > 0
      ? line(overSteps, walked.length, -overSteps * stepKcal * WALK_EFF[1])
      : null;

  if (!food && !steps) return null;
  const walkInDays = (eff: number) => overKcal / (stepKcal * eff) / WALK_IN_STEPS;
  return {
    from: week[0].date,
    to: week[week.length - 1].date,
    food,
    steps,
    netDays: (food?.shiftDays ?? 0) + (steps?.shiftDays ?? 0),
    netSteps: (food?.shiftSteps ?? 0) + (steps?.shiftSteps ?? 0),
    walkIn: food && overKcal > 0 ? { lo: walkInDays(WALK_EFF[0]), hi: walkInDays(WALK_EFF[2]) } : null,
  };
}
