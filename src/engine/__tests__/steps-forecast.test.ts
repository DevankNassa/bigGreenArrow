import { SAMPLE_KM_PER_STEP, sampleBody, sampleModel } from '../__fixtures__/steps';
import {
  basisAt,
  burnLine,
  calorieFloor,
  daysToGoal,
  estimate,
  kcalToReach,
  kmPerStep,
  levelOffKg,
  modelLine,
  pathAt,
  reachOptions,
  remaining,
  restingKcal,
  baseKcal,
  shiftDays,
  steadyBasis,
  stepLengthKm,
  walkingKcal,
  weightAfter,
  WALK_EFF,
  type ActivityDay,
} from '../steps';

const GOAL = 78;

/** Days to the goal by adding up each day's balance, instead of the closed form. */
function simulateDays(fromKg: number, kcal: number, steps: number, eff: number, offset = 0): number {
  let kg = fromKg;
  for (let d = 0; d < 20_000; d++) {
    if (kg <= GOAL) return d;
    const burn = baseKcal(kg, sampleBody) + offset + eff * walkingKcal(kg, steps * SAMPLE_KM_PER_STEP);
    kg += (kcal - burn) / 7700;
  }
  return Infinity;
}

describe('burn', () => {
  it('follows the resting formula for both sexes', () => {
    expect(restingKcal(80, { heightCm: 180, ageYears: 40, sex: 'male' })).toBe(800 + 1125 - 200 + 5);
    expect(restingKcal(80, { heightCm: 180, ageYears: 40, sex: 'female' })).toBe(800 + 1125 - 200 - 161);
    expect(baseKcal(80, sampleBody)).toBeCloseTo(1.2 * 1730);
  });

  it('is the same as a straight line in weight', () => {
    for (const kg of [60, 78, 93.2, 130]) {
      const line = burnLine(sampleBody, 7000, SAMPLE_KM_PER_STEP, 0.86, 40);
      const direct = baseKcal(kg, sampleBody) + 40 + 0.86 * walkingKcal(kg, 7000 * SAMPLE_KM_PER_STEP);
      expect(line.a * kg + line.b).toBeCloseTo(direct, 6);
    }
  });

  it('measures the step length from Health, and falls back to height', () => {
    const day = (steps: number, km: number): ActivityDay => ({ date: '2026-11-01', steps, km });
    expect(kmPerStep([day(7000, 5)], 180)).toBeCloseTo(5 / 7000);
    expect(kmPerStep([day(1000, 5)], 180)).toBeCloseTo(stepLengthKm(180)); // too few steps to measure
    expect(kmPerStep([day(7000, 50)], 180)).toBeCloseTo(stepLengthKm(180)); // a cycle ride, not steps
    expect(kmPerStep([], 180)).toBeCloseTo((0.414 * 180) / 100_000);
    expect(kmPerStep([], undefined)).toBeNull();
  });
});

describe('calorie floor', () => {
  it('is 90% of resting burn, rounded to 50', () => {
    const rmr = restingKcal(93.2, sampleBody);
    expect(calorieFloor(93.2, sampleBody)).toBe(Math.round((0.9 * rmr) / 50) * 50);
    expect(calorieFloor(93.2, sampleBody) % 50).toBe(0);
  });

  it('never goes under 1,500 for men or 1,200 for women', () => {
    expect(calorieFloor(50, { heightCm: 160, ageYears: 70, sex: 'male' })).toBe(1500);
    expect(calorieFloor(45, { heightCm: 150, ageYears: 80, sex: 'female' })).toBe(1200);
  });
});

describe('days to goal', () => {
  it.each([
    [2000, 7000, 1],
    [2000, 7000, 0.86],
    [2000, 7000, 0.72],
    [1800, 3000, 0.86],
    [2100, 12_000, 0.86],
  ])('matches a day-by-day simulation at %d kcal, %d steps, %d of walking', (kcal, steps, eff) => {
    const closed = daysToGoal(93.2, GOAL, kcal, burnLine(sampleBody, steps, SAMPLE_KM_PER_STEP, eff));
    const stepped = simulateDays(93.2, kcal, steps, eff);
    expect(Math.abs(closed - stepped)).toBeLessThan(2);
  });

  it('matches the simulation with a personal offset too', () => {
    const closed = daysToGoal(93.2, GOAL, 2000, burnLine(sampleBody, 7000, SAMPLE_KM_PER_STEP, 0.86, -150));
    expect(Math.abs(closed - simulateDays(93.2, 2000, 7000, 0.86, -150))).toBeLessThan(2);
  });

  it('is unreachable when weight levels off at or above the goal', () => {
    const line = burnLine(sampleBody, 5000, SAMPLE_KM_PER_STEP, 0.86);
    expect(levelOffKg(2300, line)).toBeGreaterThan(GOAL);
    expect(daysToGoal(93.2, GOAL, 2300, line)).toBe(Infinity);
    expect(simulateDays(93.2, 2300, 5000, 0.86)).toBe(Infinity);
  });

  it('is zero at or under the goal', () => {
    const line = burnLine(sampleBody, 5000, SAMPLE_KM_PER_STEP, 0.86);
    expect(daysToGoal(78, GOAL, 2000, line)).toBe(0);
    expect(daysToGoal(70, GOAL, 2000, line)).toBe(0);
  });

  it('agrees with the weight curve and its inverse', () => {
    const line = burnLine(sampleBody, 7000, SAMPLE_KM_PER_STEP, 0.86);
    const days = daysToGoal(93.2, GOAL, 2000, line);
    expect(weightAfter(93.2, days, 2000, line)).toBeCloseTo(GOAL, 6);
    expect(kcalToReach(93.2, GOAL, days, line)).toBeCloseTo(2000, 6);
    // At the level-off edge the goal is only just out of reach.
    expect(levelOffKg(kcalToReach(93.2, GOAL, Infinity, line), line)).toBeCloseTo(GOAL, 6);
  });
});

describe('estimate', () => {
  const basis = steadyBasis(2000, 7000);

  it('is a range from all the walking counting to 72% of it', () => {
    const e = estimate(sampleModel, sampleBody, GOAL, basis);
    if (e.kind !== 'reaches') throw new Error(e.kind);
    const at = (i: 0 | 1 | 2) => daysToGoal(93.2, GOAL, 2000, modelLine(sampleModel, sampleBody, 7000, i));
    expect(e.days.lo).toBeCloseTo(at(0), 6);
    expect(e.days.mid).toBeCloseTo(at(1), 6);
    expect(e.days.hi).toBeCloseTo(at(2), 6);
    expect(WALK_EFF).toEqual([1, 0.86, 0.72]);
    expect(e.steps.mid).toBeCloseTo(e.days.mid * 7000, 3);
    // About the design's sample: 11–13 months, 2.3–2.7 million steps.
    expect(e.days.mid / 30.4).toBeGreaterThan(11);
    expect(e.days.mid / 30.4).toBeLessThan(13);
  });

  it('is wider the less has been learned', () => {
    const width = (sdKcal: number) => {
      const e = estimate({ ...sampleModel, sdKcal }, sampleBody, GOAL, basis);
      return e.kind === 'reaches' ? e.days.hi - e.days.lo : NaN;
    };
    expect(width(45)).toBeGreaterThan(width(0));
    expect(width(125)).toBeGreaterThan(width(45));
  });

  it('leaves the slow end open when it might never get there', () => {
    const e = estimate({ ...sampleModel, sdKcal: 190 }, sampleBody, GOAL, steadyBasis(2150, 6000));
    if (e.kind !== 'reaches') throw new Error(e.kind);
    expect(e.days.hi).toBe(Infinity);
    expect(e.days.lo).toBeGreaterThan(0);
  });

  it('says where weight levels off and how short', () => {
    const e = estimate(sampleModel, sampleBody, GOAL, steadyBasis(2300, 5000));
    if (e.kind !== 'levels_off') throw new Error(e.kind);
    expect(e.levelOffKg).toBeGreaterThan(GOAL);
    expect(e.shortKg).toBeCloseTo(e.levelOffKg - GOAL, 6);
  });

  it('is reached at the goal', () => {
    expect(estimate({ ...sampleModel, weightKg: 78 }, sampleBody, GOAL, basis)).toEqual({ kind: 'reached' });
  });

  it('is the same as the path: the middle crosses the goal on the middle day', () => {
    const model = { ...sampleModel, sdKcal: 60 };
    const e = estimate(model, sampleBody, GOAL, basis);
    if (e.kind !== 'reaches') throw new Error(e.kind);
    expect(pathAt(model, sampleBody, basis, e.days.mid).mid).toBeCloseTo(GOAL, 6);
    expect(pathAt(model, sampleBody, basis, 0)).toEqual({ lo: 93.2, mid: 93.2, hi: 93.2 });
    const half = pathAt(model, sampleBody, basis, 180);
    expect(half.lo).toBeLessThan(half.mid);
    expect(half.hi).toBeGreaterThan(half.mid);
  });

  it('keeps inferred calories on one scale across the map', () => {
    const inferred = { ...sampleModel, logged: false, now: { kcal: [2060, 2020, 1980] as const, steps: 6000 } };
    expect(basisAt(inferred, 2020, 6000)).toEqual(inferred.now);
    expect(basisAt(inferred, 1920, 7000)).toEqual({ kcal: [1960, 1920, 1880], steps: 7000 });
    expect(basisAt(sampleModel, 1900, 7000)).toEqual(steadyBasis(1900, 7000));
  });

  it('counts down between weekly recomputes', () => {
    expect(remaining({ lo: 300, mid: 350, hi: Infinity }, 5)).toEqual({ lo: 295, mid: 345, hi: Infinity });
    expect(remaining({ lo: 2, mid: 4, hi: 9 }, 5)).toEqual({ lo: 0, mid: 0, hi: 4 });
  });
});

describe('a one-off', () => {
  const basis = steadyBasis(2000, 7000);

  it('moves the date by the time the extra weight takes', () => {
    const line = modelLine(sampleModel, sampleBody, 7000);
    const expected = daysToGoal(93.2 + 2000 / 7700, GOAL, 2000, line) - daysToGoal(93.2, GOAL, 2000, line);
    const shift = shiftDays(sampleModel, sampleBody, GOAL, basis, 2000)!;
    expect(shift).toBeCloseTo(expected, 6);
    // One heavy week is days, not months.
    expect(shift).toBeGreaterThan(2);
    expect(shift).toBeLessThan(7);
  });

  it('costs more days as the goal gets close', () => {
    const near = shiftDays({ ...sampleModel, weightKg: 79 }, sampleBody, GOAL, basis, 2000)!;
    expect(near).toBeGreaterThan(shiftDays(sampleModel, sampleBody, GOAL, basis, 2000)!);
  });

  it('is sooner for fewer calories and null when the goal is out of reach', () => {
    expect(shiftDays(sampleModel, sampleBody, GOAL, basis, -500)!).toBeLessThan(0);
    expect(shiftDays(sampleModel, sampleBody, GOAL, steadyBasis(2400, 4000), 500)).toBeNull();
  });
});

describe('a goal out of reach', () => {
  const stuck = steadyBasis(2300, 5000);
  const floor = calorieFloor(93.2, sampleBody);

  it('offers eating less or walking more that takes about 24 months', () => {
    const { eat, walk, both } = reachOptions(sampleModel, sampleBody, GOAL, stuck, floor);
    const months = (kcal: number, steps: number) =>
      daysToGoal(93.2, GOAL, kcal, modelLine(sampleModel, sampleBody, steps)) / 30.4;
    expect(months(eat!.kcal, 5000)).toBeCloseTo(24, 0);
    expect(eat!.kcal).toBe(2300 - eat!.less);
    expect(months(2300, walk!.steps)).toBeLessThanOrEqual(24.1);
    expect(walk!.more).toBe(walk!.steps - 5000);
    expect(both).toBeNull();
  });

  it('never suggests eating below the floor', () => {
    for (const goalKg of [78, 70, 62, 55]) {
      for (const kcal of [2000, 2300, 2800]) {
        for (const steps of [1000, 5000, 9000]) {
          const r = reachOptions(sampleModel, sampleBody, goalKg, steadyBasis(kcal, steps), floor);
          if (r.eat) expect(r.eat.kcal).toBeGreaterThanOrEqual(floor);
          if (r.both) expect(r.both.kcal).toBeGreaterThanOrEqual(floor);
          if (r.walk) expect(r.walk.steps).toBeLessThanOrEqual(20_000);
        }
      }
    }
  });

  it('falls back to the floor plus steps when neither works alone', () => {
    const far = reachOptions(sampleModel, sampleBody, 60, steadyBasis(2900, 2000), floor);
    expect(far.eat).toBeNull();
    expect(far.walk).toBeNull();
    expect(far.both!.kcal).toBe(floor);
    const months =
      daysToGoal(93.2, 60, floor, modelLine(sampleModel, sampleBody, far.both!.steps)) / 30.4;
    expect(months).toBeLessThanOrEqual(24.1);
  });

  it('offers nothing when nothing sane reaches it', () => {
    expect(reachOptions(sampleModel, sampleBody, 40, steadyBasis(2300, 5000), floor)).toEqual({
      eat: null,
      walk: null,
      both: null,
    });
  });
});
