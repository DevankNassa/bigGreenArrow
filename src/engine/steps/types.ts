import type { IsoDate } from '../types';

export type Sex = 'male' | 'female';

/** What the resting-burn formula needs. */
export interface Body {
  heightCm: number;
  ageYears: number;
  sex: Sex;
}

/**
 * One local calendar day (midnight to midnight) as Health's daily statistics
 * report it. A field is missing when Health has nothing for that day, which is
 * not the same as zero.
 */
export interface ActivityDay {
  date: IsoDate;
  steps?: number;
  /** Walking + running distance. */
  km?: number;
  /** Calories eaten. */
  kcal?: number;
}

/** A value for each of WALK_EFF: all walking counts, middle, least. */
export type PerEff = readonly [fast: number, mid: number, slow: number];

/** What has been learned about one person. Kept for a week at a time (RELEARN_DAYS). */
export interface BurnModel {
  /** The day it was learned. Forecasts count from here. */
  date: IsoDate;
  /** Trend weight that day. */
  weightKg: number;
  kmPerStep: number;
  /** Personal burn above (or below) the formula, kcal a day. Zero when no food is logged. */
  offset: PerEff;
  /** One sd of what is still unknown, in kcal a day. Shrinks as data comes in. */
  sdKcal: number;
  /** How the person eats and walks now. `kcal` is logged, or inferred from the trend's slope. */
  now: { kcal: PerEff; steps: number };
  /** Whether `now.kcal` and the offset come from food logged in Health. */
  logged: boolean;
  /** Days with a weigh-in that went into it. */
  weighIns: number;
}

/** What a forecast assumes is eaten and walked each day. */
export interface Basis {
  kcal: PerEff;
  steps: number;
}
