import {
  ACHIEVEMENTS,
  COUNTRIES,
  PLANET,
  achievementStates,
  lastTwoWeeks,
  plates,
  sortAchievements,
  stepTotals,
  trendKgOn,
  uncelebrated,
  weeklyPoints,
  type ActivityDay,
  type StepTotals,
} from '../steps';
import { addDays } from '../__fixtures__/weigh-ins';
import { TODAY } from '../__fixtures__/steps';

const totals = (over: Partial<StepTotals>): StepTotals => ({
  steps: 0,
  km: 0,
  kcal: 0,
  kilos: 0,
  today: 0,
  week: 0,
  bestDay: 0,
  daysAtLeast: () => 0,
  any: true,
  ...over,
});
const done = (t: StepTotals, country?: string, celebrated: string[] = []) =>
  achievementStates(t, country, celebrated)
    .filter((s) => s.done)
    .map((s) => s.achievement.id);

describe('the 30 achievements', () => {
  it('are 30, with unique ids and four hidden', () => {
    expect(ACHIEVEMENTS).toHaveLength(30);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(30);
    expect(ACHIEVEMENTS.filter((a) => a.hidden)).toHaveLength(4);
  });

  it('start with none done', () => {
    expect(done(totals({}))).toEqual([]);
    expect(done(totals({}), 'IN')).toEqual([]);
  });

  it.each(ACHIEVEMENTS.map((a) => [a.id, a] as const))('%s is earned at its mark and not before', (id, a) => {
    const at = (share: number): StepTotals => {
      switch (a.kind) {
        case 'total':
          return totals({ steps: a.steps * share });
        case 'first_day':
          return totals({ bestDay: a.steps * share });
        case 'days_over':
          return totals({ daysAtLeast: (n) => (n === 5000 ? Math.floor(a.days * share) : 0) });
        case 'kilos':
          return totals({ kcal: a.kilos * 7700 * share });
        case 'planet': {
          const km = PLANET.find((p) => p.id === a.place)!.km ?? COUNTRIES.IN.km;
          return totals({ km: km * share });
        }
      }
    };
    expect(done(at(0.99), 'IN')).not.toContain(id);
    expect(done(at(1), 'IN')).toContain(id);
  });

  it('need a country for the country one', () => {
    const t = totals({ km: 50_000 });
    expect(done(t)).not.toContain('planet-country');
    expect(done(t, 'ZZ')).not.toContain('planet-country');
    expect(done(t, 'IN')).toContain('planet-country');
  });

  it('cannot do kilos without a weight', () => {
    expect(done(totals({ kcal: null }))).toEqual([]);
  });

  it('are celebrated once each, and stay done if Health loses days', () => {
    const t = totals({ steps: 60_000, bestDay: 7400 });
    const states = achievementStates(t, undefined, ['total-10000']);
    expect(uncelebrated(states, ['total-10000']).map((s) => s.achievement.id)).toEqual([
      'total-50000',
      'first-5000',
      'first-7000',
    ]);
    expect(done(totals({}), undefined, ['total-10000'])).toEqual(['total-10000']);
    expect(uncelebrated(achievementStates(totals({}), undefined, ['total-10000']), ['total-10000'])).toEqual([]);
  });

  it('list done first, then the closest, then hidden', () => {
    const sorted = sortAchievements(achievementStates(totals({ steps: 90_000, bestDay: 5200, km: 41 }), undefined, []));
    const rank = sorted.map((s) => (s.done ? 0 : s.achievement.hidden ? 2 : 1));
    expect([...rank].sort()).toEqual(rank);
    const pending = sorted.filter((s) => !s.done && !s.achievement.hidden);
    expect(pending[0].achievement.id).toBe('planet-marathon');
    expect(pending.map((s) => s.fraction)).toEqual(pending.map((s) => s.fraction).sort((a, b) => b - a));
  });
});

describe('planet distances', () => {
  it('go from shortest to longest', () => {
    const km = PLANET.map((p) => p.km ?? COUNTRIES.IN.km);
    expect([...km].sort((a, b) => a - b)).toEqual(km);
  });
});

describe('step totals', () => {
  const series = [
    { date: addDays(TODAY, -20), trendKg: 96 },
    { date: addDays(TODAY, -3), trendKg: 94 },
  ];
  const day = (ago: number, over: Partial<ActivityDay>): ActivityDay => ({ date: addDays(TODAY, -ago), ...over });

  it('count from the start date, today included', () => {
    const days = [
      day(30, { steps: 50_000, km: 35 }),
      day(8, { steps: 6000, km: 4.2 }),
      day(2, { steps: 5000, km: 3.5 }),
      day(1, {}),
      day(0, { steps: 1000, km: 0.7 }),
    ];
    const t = stepTotals(days, addDays(TODAY, -10), TODAY, series, 0.0007);
    expect(t.steps).toBe(12_000);
    expect(t.km).toBeCloseTo(8.4);
    expect(t.today).toBe(1000);
    expect(t.week).toBe(6000);
    expect(t.bestDay).toBe(6000);
    expect(t.daysAtLeast(5000)).toBe(2);
    // Each day at the weight it was walked at.
    expect(t.kcal).toBeCloseTo(0.5 * (96 * 4.2 + 94 * 3.5 + 94 * 0.7));
    expect(t.kilos).toBeCloseTo(t.kcal! / 7700);
    expect(t.any).toBe(true);
  });

  it('work the distance out from steps when Health has none', () => {
    const t = stepTotals([day(0, { steps: 10_000 })], TODAY, TODAY, series, 0.0007);
    expect(t.km).toBeCloseTo(7);
    expect(stepTotals([day(0, { steps: 10_000 })], TODAY, TODAY, series, null).km).toBe(0);
  });

  it('say when there is nothing, and no calories without a weight', () => {
    const t = stepTotals([day(0, {})], TODAY, TODAY, [], 0.0007);
    expect(t).toMatchObject({ steps: 0, any: false, kcal: null, bestDay: 0 });
  });

  it('find the trend weight that applied on a day', () => {
    expect(trendKgOn(series, addDays(TODAY, -30))).toBe(96);
    expect(trendKgOn(series, addDays(TODAY, -4))).toBe(96);
    expect(trendKgOn(series, TODAY)).toBe(94);
    expect(trendKgOn([], TODAY)).toBeNull();
  });
});

describe('plates', () => {
  it('are one per kilo from the starting trend to the goal', () => {
    expect(plates(96, 78, 0.9)).toEqual({ total: 18, filled: 0.9 });
    expect(plates(96, 78, 40)).toEqual({ total: 18, filled: 18 });
    expect(plates(78.3, 78, 0)).toEqual({ total: 1, filled: 0 });
  });

  it('need something to lose', () => {
    expect(plates(78, 78, 1)).toBeNull();
    expect(plates(null, 78, 1)).toBeNull();
  });
});

describe('weekly points for the trail', () => {
  const days = Array.from({ length: 21 }, (_, i): ActivityDay => ({
    date: addDays(TODAY, i - 21),
    steps: 1000 * (1 + Math.floor(i / 7)),
    ...(i >= 14 && { kcal: i === 20 ? 200 : 2100 }),
  }));

  it('average logged days only, and leave out weeks without enough', () => {
    expect(weeklyPoints(days, TODAY, 6)).toEqual([{ end: addDays(TODAY, -1), kcal: 2100, steps: 3000 }]);
  });

  it('can infer calories instead', () => {
    const inferred = weeklyPoints(days, TODAY, 6, () => 2222);
    expect(inferred.map((p) => p.steps)).toEqual([1000, 2000, 3000]);
    expect(inferred.every((p) => p.kcal === 2222)).toBe(true);
    expect(weeklyPoints(days, TODAY, 6, () => null)).toEqual([]);
  });
});

describe('the last two weeks', () => {
  const day = (ago: number, over: Partial<ActivityDay>): ActivityDay => ({ date: addDays(TODAY, -ago), ...over });

  it('average the days before today that have something', () => {
    const days = [
      day(20, { steps: 1, kcal: 9000 }),
      ...Array.from({ length: 14 }, (_, i) => day(14 - i, { steps: 6000, ...(i % 2 === 0 && { kcal: 2100 }) })),
      day(0, { steps: 99, kcal: 900 }),
    ];
    expect(lastTwoWeeks(days, TODAY)).toEqual({ kcal: 2100, steps: 6000 });
  });

  it('say nothing with too little', () => {
    expect(lastTwoWeeks([day(1, { steps: 5000, kcal: 2000 })], TODAY)).toEqual({ kcal: null, steps: null });
  });
});
