/** Energy in a kilo of body weight, the usual rule of thumb. */
export const KCAL_PER_KG = 7700;

/** Multiplies resting burn to cover a day of ordinary living before any counted walking. */
export const ACTIVITY_FACTOR = 1.2;

/** Net cost of level walking (derived from the ACSM walking equation). */
export const WALK_KCAL_PER_KG_KM = 0.5;

/** Step length as a share of height, used only when Health has no walking distance. */
export const STEP_LENGTH_PER_HEIGHT = 0.414;

/**
 * How much of the walking energy counts: all of it, the middle, and all of it
 * less the body's average 28% compensation (Careau et al. 2021). The estimate's
 * range runs from the first to the last.
 */
export const WALK_EFF = [1, 0.86, 0.72] as const;

/**
 * The lowest calorie plan the app ever shows or suggests: 90% of resting burn,
 * rounded to 50, and never under 1,500 (male) or 1,200 (female). A cautious
 * heuristic, not medical guidance; the UI says to talk to a doctor before
 * going lower.
 */
export const CALORIE_FLOOR_RMR_SHARE = 0.9;
export const CALORIE_FLOOR_ROUND_TO = 50;
export const CALORIE_FLOOR_KCAL = { male: 1500, female: 1200 } as const;

/** The estimate is for adults (the resting-burn formula is). */
export const MIN_AGE_YEARS = 18;

/** A day with less than this logged is treated as partly logged and skipped. */
export const PARTIAL_INTAKE_KCAL = 800;

/** No forecast until there are weigh-ins on this many days inside the learning window. */
export const FORECAST_MIN_WEIGH_INS = 14;

/** Weigh-ins, steps and food this many days back teach the estimate. */
export const LEARN_WINDOW_DAYS = 56;

/** Day-to-day scale noise behind the slope's uncertainty. */
export const SCALE_NOISE_KG = 0.7;

/**
 * How far one person's burn sits from the formula, in kcal a day (one sd).
 * About 22% of people are off by more than 10% of resting burn, and how active
 * the rest of the day is varies too.
 */
export const BURN_PRIOR_SD_KCAL = 200;

/** The learned offset is never larger than this, so duplicated or missing food logs can't run away with it. */
export const MAX_BURN_OFFSET_KCAL = 500;

/** How far real eating sits from the plan when nothing is logged (one sd). */
export const INTAKE_PRIOR_SD_KCAL = 400;

/** Day-to-day spread of logged calories, for how well the logged days stand for the missing ones. */
export const DAILY_INTAKE_SD_KCAL = 500;

/** Food counts as logged when at least this share of the days since the first log has an entry. */
export const LOGGED_MIN_SHARE = 0.6;

/** How someone eats and walks now is their last four weeks, so one heavy day doesn't decide it. */
export const NOW_DAYS = 28;

/** "My last 2 weeks" on the map. */
export const LAST_WEEKS_DAYS = 14;

/** The shown estimate is learned again at most this often, so it doesn't jump. */
export const RELEARN_DAYS = 7;

export const DAYS_PER_MONTH = 30.4;

/** Anything further off than this counts as levelling off. */
export const MAX_FORECAST_DAYS = 3650;

/** A goal out of reach is answered with what reaches it in about this long. */
export const REACH_MONTHS = 24;

/** More steps a day than this is never suggested. */
export const MAX_SUGGESTED_STEPS = 20_000;

/** The most "Walk it in" ever adds to a day. */
export const WALK_IN_STEPS = 1000;
