import type { IsoDate } from '../types';
import {
  ACTIVITY_FACTOR,
  CALORIE_FLOOR_KCAL,
  CALORIE_FLOOR_RMR_SHARE,
  CALORIE_FLOOR_ROUND_TO,
  STEP_LENGTH_PER_HEIGHT,
  WALK_KCAL_PER_KG_KM,
} from './constants';
import type { ActivityDay, Body, Sex } from './types';

const SEX_TERM: Record<Sex, number> = { male: 5, female: -161 };

/** Age this year, from a birth year (the formula needs no more than that). */
export function ageInYear(birthYear: number, today: IsoDate): number {
  return Number(today.slice(0, 4)) - birthYear;
}

/** The part of resting burn that doesn't depend on weight. */
function bodyTerm(body: Body): number {
  return 6.25 * body.heightCm - 5 * body.ageYears + SEX_TERM[body.sex];
}

/** Resting burn (Mifflin–St Jeor), kcal a day. */
export function restingKcal(kg: number, body: Body): number {
  return 10 * kg + bodyTerm(body);
}

/** Burn on an ordinary day before counted walking, kcal. */
export function baseKcal(kg: number, body: Body): number {
  return ACTIVITY_FACTOR * restingKcal(kg, body);
}

/** Energy to walk `km` at `kg`, over and above resting. */
export function walkingKcal(kg: number, km: number): number {
  return WALK_KCAL_PER_KG_KM * kg * km;
}

/**
 * Daily burn as a straight line in body weight, `a · kg + b`, at a given number
 * of steps a day. `eff` is how much of the walking energy counts.
 */
export interface BurnLine {
  a: number;
  b: number;
}

export function burnLine(body: Body, stepsPerDay: number, kmPerStep: number, eff: number, offsetKcal = 0): BurnLine {
  return {
    a: ACTIVITY_FACTOR * 10 + eff * WALK_KCAL_PER_KG_KM * stepsPerDay * kmPerStep,
    b: ACTIVITY_FACTOR * bodyTerm(body) + offsetKcal,
  };
}

/** The lowest calorie plan the app will show or suggest at this weight. See CALORIE_FLOOR_RMR_SHARE. */
export function calorieFloor(kg: number, body: Body): number {
  const share =
    Math.round((CALORIE_FLOOR_RMR_SHARE * restingKcal(kg, body)) / CALORIE_FLOOR_ROUND_TO) * CALORIE_FLOOR_ROUND_TO;
  return Math.max(share, CALORIE_FLOOR_KCAL[body.sex]);
}

export function stepLengthKm(heightCm: number): number {
  return (STEP_LENGTH_PER_HEIGHT * heightCm) / 100_000;
}

/** Real step lengths; a measured average outside this is a glitch, e.g. distance without steps. */
const STEP_KM_RANGE = [0.0004, 0.0011] as const;
/** Fewer steps than this can't measure a step length. */
const MIN_STEPS_TO_MEASURE = 5000;

/**
 * Distance per step, measured from days with both steps and distance. Falls
 * back to the height formula, and to null without a height.
 */
export function kmPerStep(days: readonly ActivityDay[], heightCm: number | undefined): number | null {
  let steps = 0;
  let km = 0;
  for (const d of days) {
    if (!d.steps || !d.km) continue;
    steps += d.steps;
    km += d.km;
  }
  const measured = km / steps;
  if (steps >= MIN_STEPS_TO_MEASURE && measured >= STEP_KM_RANGE[0] && measured <= STEP_KM_RANGE[1]) return measured;
  return heightCm === undefined ? null : stepLengthKm(heightCm);
}
