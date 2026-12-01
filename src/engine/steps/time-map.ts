import { DAYS_PER_MONTH } from './constants';
import { kcalToReach, modelLine } from './forecast';
import type { Body, BurnModel } from './types';

/** Calories a day across, steps a day up. */
export interface MapBounds {
  kcal: readonly [lo: number, hi: number];
  steps: readonly [lo: number, hi: number];
}

export interface TimeMap {
  bounds: MapBounds;
  floorKcal: number;
  /** Months to the goal at each band's slow edge, fastest first. */
  bands: number[];
  /** The calories that take `months` at `steps` a day; Infinity is where weight levels off at the goal. */
  kcalAt: (months: number, steps: number) => number;
}

/** Band edges that read well; each person gets five neighbours from here. */
const BAND_MONTHS = [1, 2, 3, 4, 6, 9, 12, 18, 30, 48, 72, 120];
const BANDS = 5;

const MIN_TOP_STEPS = 10_000;
const MAX_TOP_STEPS = 30_000;
const MIN_KCAL_SPAN = 500;
/** Share of the width, halfway up, that shows where weight levels off. */
const OFF_SHARE = 0.3;
const MAX_KCAL_SPAN = 1600;

const floorTo = (n: number, to: number) => Math.floor(n / to) * to;
const ceilTo = (n: number, to: number) => Math.ceil(n / to) * to;

/**
 * The time map for one person: bounds that hold their plan and where they are
 * now, with some of the reachable area and some of the "levels off" area in
 * view, and band edges that fit the times found there.
 */
export function timeMap(
  model: BurnModel,
  body: Body,
  goalKg: number,
  floorKcal: number,
  points: readonly { kcal: number; steps: number }[],
): TimeMap {
  const kcalAt = (months: number, steps: number) =>
    kcalToReach(model.weightKg, goalKg, months * DAYS_PER_MONTH, modelLine(model, body, steps));

  const stepValues = points.map((p) => p.steps).filter((s) => s > 0);
  const least = stepValues.length > 0 ? Math.min(...stepValues) : MIN_TOP_STEPS / 2;
  const most = stepValues.length > 0 ? Math.max(...stepValues) : MIN_TOP_STEPS / 2;
  const bottom = Math.max(0, Math.min(5000, floorTo(least * 0.75, 1000)));
  let top = Math.min(MAX_TOP_STEPS, Math.max(MIN_TOP_STEPS, ceilTo(most * 2, 1000)));
  // Far from the goal even at the floor: look higher up until some of the map gets there.
  while (top < MAX_TOP_STEPS && kcalAt(Infinity, top) < floorKcal + 150) top += 1000;

  const left = floorKcal - 100;
  const halfway = kcalAt(Infinity, (bottom + top) / 2);
  const wanted = Math.max(
    kcalAt(Infinity, top) + 50,
    (halfway - OFF_SHARE * left) / (1 - OFF_SHARE),
    ...points.map((p) => p.kcal + 60),
    left + MIN_KCAL_SPAN,
  );
  const right = ceilTo(Math.min(wanted, left + MAX_KCAL_SPAN), 50);

  // From the fastest time on the map, at the floor with the most steps.
  const fastest = fastestMonths(model, goalKg, floorKcal, kcalAt, top);
  const start = Math.max(0, BAND_MONTHS.findIndex((m) => m > fastest));
  const bands = BAND_MONTHS.slice(Math.min(start, BAND_MONTHS.length - BANDS)).slice(0, BANDS);

  return { bounds: { kcal: [left, right], steps: [bottom, top] }, floorKcal, bands, kcalAt };
}

/** Months to the goal at the map's best allowed corner. */
function fastestMonths(
  model: BurnModel,
  goalKg: number,
  floorKcal: number,
  kcalAt: TimeMap['kcalAt'],
  steps: number,
): number {
  if (model.weightKg <= goalKg || kcalAt(Infinity, steps) <= floorKcal) return Infinity;
  // kcalAt rises with months, so walk the band list rather than inverting it.
  let lo = 0.1;
  let hi = 240;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (kcalAt(mid, steps) >= floorKcal) hi = mid;
    else lo = mid;
  }
  return hi;
}
