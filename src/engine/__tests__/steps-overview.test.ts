import { TODAY, sampleBody, sampleGoal, simulate } from '../__fixtures__/steps';
import { addDays, gainGoal, maintainGoal } from '../__fixtures__/weigh-ins';
import {
  isFresh,
  modelKey,
  stepsOverview,
  type Forecast,
  type OverviewInput,
  type StepsSettings,
  type StoredModel,
} from '../steps';

const settings: StepsSettings = {
  startDate: addDays(TODAY, -30),
  caloriePlan: 2000,
  stepPlan: 7000,
  readCalories: true,
  heightCm: sampleBody.heightCm,
  birthYear: 2026 - sampleBody.ageYears,
  sex: sampleBody.sex,
};

function input(over: Partial<OverviewInput> = {}, sim: Partial<Parameters<typeof simulate>[0]> = {}): OverviewInput {
  const { series, days } = simulate({
    start: addDays(TODAY, -56),
    days: 57,
    fromKg: 96,
    kcal: () => 2000,
    steps: () => 7000,
    ...sim,
  });
  return { today: TODAY, goal: sampleGoal, series, days, settings, ...over };
}

function ok(i: OverviewInput): Forecast {
  const { forecast } = stepsOverview(i);
  if (forecast.status !== 'ok') throw new Error(forecast.status);
  return forecast;
}

describe('when there is a forecast', () => {
  it('needs a weight-loss goal with a target', () => {
    for (const goal of [gainGoal, maintainGoal, { ...sampleGoal, targetKg: undefined }]) {
      const o = stepsOverview(input({ goal }));
      expect(o.forecast).toEqual({ status: 'no_goal' });
      expect(o.plates).toBeNull();
      // Steps and achievements still work.
      expect(o.totals.steps).toBe(31 * 7000);
    }
  });

  it('needs height, birth year and sex', () => {
    for (const gone of ['heightCm', 'birthYear', 'sex'] as const) {
      const o = stepsOverview(input({ settings: { ...settings, [gone]: undefined } }));
      expect(o.forecast).toEqual({ status: 'no_profile' });
      expect(o.totals.steps).toBeGreaterThan(0);
    }
  });

  it('needs 14 days of weigh-ins', () => {
    const i = input();
    expect(stepsOverview({ ...i, series: i.series.slice(-10) }).forecast).toEqual({
      status: 'too_little',
      weighIns: 10,
      needed: 14,
    });
  });

  it('needs steps', () => {
    const i = input();
    expect(stepsOverview({ ...i, days: i.days.map((d) => ({ date: d.date, kcal: d.kcal })) }).forecast).toEqual({
      status: 'no_steps',
    });
  });

  it('is over once the goal is reached', () => {
    expect(stepsOverview(input({ goal: { ...sampleGoal, targetKg: 95 } })).forecast).toEqual({ status: 'reached' });
  });
});

describe('what it assumes', () => {
  it('is the plan when food is logged, with no drift while it is followed', () => {
    const f = ok(input());
    expect(f.basisKind).toBe('plan');
    expect(f.basis).toEqual({ kcal: [2000, 2000, 2000], steps: 7000 });
    expect(f.estimate.kind).toBe('reaches');
    expect(f.drift).toBeNull();
  });

  it('is what is eaten and walked now without a plan, or without logs', () => {
    expect(ok(input({ settings: { ...settings, caloriePlan: undefined } })).basisKind).toBe('now');
    const unlogged = ok(input({ settings: { ...settings, readCalories: false } }));
    expect(unlogged.basisKind).toBe('now');
    expect(unlogged.basis.steps).toBe(7000);
  });

  it('points out where the last four weeks lead when that is much later than the plan', () => {
    const f = ok(input({}, { kcal: () => 2350, steps: () => 4000 }));
    expect(f.basisKind).toBe('plan');
    expect(f.drift?.kind).toBe('levels_off');
  });

  it('says nothing about one heavy day', () => {
    expect(ok(input({}, { kcal: (i) => (i === 52 ? 4000 : 2000) })).drift).toBeNull();
  });

  it('never uses a plan below the floor', () => {
    const f = ok(input({ settings: { ...settings, caloriePlan: 1000 } }));
    expect(f.basis.kcal[1]).toBe(f.floorKcal);
    expect(f.floorKcal).toBeGreaterThanOrEqual(1500);
  });
});

describe('weekly recompute', () => {
  const key = modelKey(settings);

  it('offers a new model to store, then keeps showing it for a week', () => {
    const first = stepsOverview(input());
    const stored = first.toStore!;
    expect(stored.key).toBe(key);

    // Six days on, with a big swing in the meantime: the same model, a little closer.
    const later = addDays(TODAY, 6);
    const i = input({ today: later, stored });
    const o = stepsOverview({ ...i, series: [...i.series, { ...i.series[56], date: later, day: i.series[56].day + 6, trendKg: 90 }] });
    expect(o.toStore).toBeNull();
    expect((o.forecast as Forecast).model).toBe(stored.model);
    expect((o.forecast as Forecast).elapsedDays).toBe(6);
  });

  it('learns again after seven days, or when the body behind it changes', () => {
    const stored = stepsOverview(input()).toStore!;
    expect(isFresh(stored, key, addDays(TODAY, 6))).toBe(true);
    expect(isFresh(stored, key, addDays(TODAY, 7))).toBe(false);
    expect(isFresh(stored, modelKey({ ...settings, heightCm: 170 }), TODAY)).toBe(false);
    expect(isFresh(undefined, key, TODAY)).toBe(false);
    // A clock set back doesn't freeze it forever.
    expect(isFresh({ ...stored, model: { ...stored.model, date: addDays(TODAY, 3) } }, key, TODAY)).toBe(false);
  });

  it('shows a changed plan at once', () => {
    const stored: StoredModel = stepsOverview(input()).toStore!;
    const f = ok(input({ stored, settings: { ...settings, caloriePlan: 1900 } }));
    expect(f.model).toBe(stored.model);
    expect(f.basis.kcal[1]).toBe(1900);
  });
});
