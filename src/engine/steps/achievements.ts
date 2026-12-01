import { KCAL_PER_KG } from './constants';
import { PLANET, planetKm, type PlanetId } from './planet';
import type { StepTotals } from './totals';

/** Days at or over this many steps count toward the "days over" achievements. */
export const GOOD_DAY_STEPS = 5000;

export type Achievement = { id: string; hidden?: true } & (
  | { kind: 'total'; steps: number }
  | { kind: 'first_day'; steps: number }
  | { kind: 'days_over'; days: number }
  | { kind: 'kilos'; kilos: number }
  | { kind: 'planet'; place: PlanetId }
);

/**
 * All 30. Every one is worked out from the days walked, so nothing is stored
 * but which have been celebrated. No streaks: a missed day loses nothing.
 */
export const ACHIEVEMENTS: readonly Achievement[] = [
  ...[10_000, 50_000, 100_000, 250_000, 500_000, 1_000_000, 2_000_000, 3_000_000, 4_000_000, 5_000_000].map(
    (steps): Achievement => ({ id: `total-${steps}`, kind: 'total', steps, ...(steps === 250_000 && { hidden: true }) }),
  ),
  ...[5000, 7000, 10_000].map(
    (steps): Achievement => ({ id: `first-${steps}`, kind: 'first_day', steps, ...(steps === 10_000 && { hidden: true }) }),
  ),
  ...[7, 30, 50, 100, 200, 365].map(
    (days): Achievement => ({ id: `days-${days}`, kind: 'days_over', days, ...(days === 100 && { hidden: true }) }),
  ),
  ...[1, 5, 10].map(
    (kilos): Achievement => ({ id: `kilos-${kilos}`, kind: 'kilos', kilos, ...(kilos === 5 && { hidden: true }) }),
  ),
  ...PLANET.filter((p) => !p.listOnly).map((p): Achievement => ({ id: `planet-${p.id}`, kind: 'planet', place: p.id })),
];

export interface AchievementState {
  achievement: Achievement;
  done: boolean;
  /** Progress in the achievement's own unit: steps, days, kilocalories or km. */
  value: number;
  /** Null when it can't be measured yet (no country set). */
  target: number | null;
  /** 0 to 1. */
  fraction: number;
}

/**
 * Where every achievement stands. One that has been celebrated stays done,
 * even if Health later loses the days behind it.
 */
export function achievementStates(
  totals: StepTotals,
  country: string | undefined,
  celebrated: readonly string[],
): AchievementState[] {
  return ACHIEVEMENTS.map((a) => {
    const [value, target] = progress(a, totals, country);
    const done = celebrated.includes(a.id) || (target !== null && value >= target);
    const fraction = done ? 1 : target === null ? 0 : Math.min(1, value / target);
    return { achievement: a, done, value, target, fraction };
  });
}

function progress(a: Achievement, t: StepTotals, country: string | undefined): [value: number, target: number | null] {
  switch (a.kind) {
    case 'total':
      return [t.steps, a.steps];
    case 'first_day':
      return [t.bestDay, a.steps];
    case 'days_over':
      return [t.daysAtLeast(GOOD_DAY_STEPS), a.days];
    case 'kilos':
      return [t.kcal ?? 0, a.kilos * KCAL_PER_KG];
    case 'planet':
      return [t.km, planetKm(PLANET.find((p) => p.id === a.place)!, country)];
  }
}

/** Earned but not yet celebrated, in the list's order. */
export function uncelebrated(states: readonly AchievementState[], celebrated: readonly string[]): AchievementState[] {
  return states.filter((s) => s.done && !celebrated.includes(s.achievement.id));
}

/** Done first, then what is closest, then the hidden ones. */
export function sortAchievements(states: readonly AchievementState[]): AchievementState[] {
  const rank = (s: AchievementState) => (s.done ? 0 : s.achievement.hidden ? 2 : 1);
  return [...states].sort((x, y) => rank(x) - rank(y) || (rank(x) === 1 ? y.fraction - x.fraction : 0));
}
