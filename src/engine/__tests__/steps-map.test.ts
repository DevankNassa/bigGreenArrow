import { sampleBody, sampleModel } from '../__fixtures__/steps';
import { calorieFloor, daysToGoal, modelLine, timeMap, type Body, type BurnModel } from '../steps';

const floor = calorieFloor(93.2, sampleBody);
const points = [
  { kcal: 2320, steps: 2700 },
  { kcal: 2120, steps: 6100 },
  { kcal: 2000, steps: 7000 },
];

describe('time map', () => {
  const map = timeMap(sampleModel, sampleBody, 78, floor, points);

  it('holds the plan, the weeks and a strip below the floor', () => {
    const [k0, k1] = map.bounds.kcal;
    const [s0, s1] = map.bounds.steps;
    for (const p of points) {
      expect(p.kcal).toBeGreaterThan(k0);
      expect(p.kcal).toBeLessThan(k1);
      expect(p.steps).toBeGreaterThanOrEqual(s0);
      expect(p.steps).toBeLessThan(s1);
    }
    expect(k0).toBeLessThan(floor);
    expect(k1).toBeGreaterThan(floor);
  });

  it('picks the design\'s bands for its sample person', () => {
    expect(map.bands).toEqual([6, 9, 12, 18, 30]);
  });

  it('puts each band where the forecast says it is', () => {
    for (const months of map.bands) {
      const kcal = map.kcalAt(months, 7000);
      const days = daysToGoal(93.2, 78, kcal, modelLine(sampleModel, sampleBody, 7000));
      expect(days / 30.4).toBeCloseTo(months, 6);
    }
    expect(daysToGoal(93.2, 78, map.kcalAt(Infinity, 7000) + 1, modelLine(sampleModel, sampleBody, 7000))).toBe(Infinity);
  });

  it('is in order: more time means more calories', () => {
    const at = [...map.bands, Infinity].map((m) => map.kcalAt(m, 7000));
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  const people: [string, BurnModel, Body, number][] = [
    ['close to the goal', { ...sampleModel, weightKg: 80 }, sampleBody, 78],
    ['a kilo away', { ...sampleModel, weightKg: 79 }, sampleBody, 78],
    ['far from the goal', { ...sampleModel, weightKg: 150 }, { heightCm: 190, ageYears: 35, sex: 'male' }, 85],
    ['a small person', { ...sampleModel, weightKg: 64, kmPerStep: 0.00062 }, { heightCm: 155, ageYears: 55, sex: 'female' }, 56],
    ['a goal below what the floor reaches', { ...sampleModel, weightKg: 70 }, { heightCm: 165, ageYears: 70, sex: 'male' }, 52],
    ['a slow burner', { ...sampleModel, offset: [-400, -400, -400] }, sampleBody, 78],
    ['a fast burner', { ...sampleModel, offset: [400, 400, 400] }, sampleBody, 78],
  ];

  it.each(people)('stays usable for %s', (_name, model, body, goalKg) => {
    const f = calorieFloor(model.weightKg, body);
    for (const pts of [[], [{ kcal: 2000, steps: 0 }], [{ kcal: 5200, steps: 22_000 }], [{ kcal: 900, steps: 400 }]]) {
      const m = timeMap(model, body, goalKg, f, pts);
      const [k0, k1] = m.bounds.kcal;
      const [s0, s1] = m.bounds.steps;
      expect(k0).toBeLessThan(f);
      expect(k1 - f).toBeGreaterThanOrEqual(300);
      expect(k1 - k0).toBeLessThanOrEqual(1700);
      expect(s1 - s0).toBeGreaterThanOrEqual(5000);
      expect(s1).toBeLessThanOrEqual(30_000);
      expect(m.bands).toHaveLength(5);
      expect([...m.bands].sort((a, b) => a - b)).toEqual(m.bands);
      for (const v of [k0, k1, s0, s1, ...m.bands]) expect(Number.isFinite(v)).toBe(true);
    }
  });
});
