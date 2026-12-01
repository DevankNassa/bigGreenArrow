import { TODAY, sampleBody, sampleModel } from '../__fixtures__/steps';
import { addDays } from '../__fixtures__/weigh-ins';
import { shiftDays, steadyBasis, walkingKcal, weekLedger, type ActivityDay } from '../steps';

const basis = steadyBasis(2000, 7000);
const plan = { kcal: 2000, steps: 7000 };
const week = (kcal: (number | undefined)[], steps: (number | undefined)[]): ActivityDay[] =>
  kcal.map((k, i) => ({
    date: addDays(TODAY, i - 7),
    ...(k !== undefined && { kcal: k }),
    ...(steps[i] !== undefined && { steps: steps[i] }),
  }));
const ledger = (days: ActivityDay[], p: { kcal?: number; steps?: number } = plan, b = basis) =>
  weekLedger({ days, today: TODAY, plan: p, model: sampleModel, body: sampleBody, goalKg: 78, basis: b });

const even = Array.from({ length: 7 }, () => 7000);

describe('why it moved', () => {
  it('turns calories over plan into steps and days', () => {
    const l = ledger(week([2000, 2000, 4000, 2000, 2000, 2000, 2000], even))!;
    expect(l.food!.over).toBe(2000);
    expect(l.food!.shiftDays).toBeCloseTo(shiftDays(sampleModel, sampleBody, 78, basis, 2000)!, 6);
    expect(l.food!.shiftSteps).toBeCloseTo(l.food!.shiftDays * 7000, 6);
    expect(l.steps!.over).toBe(0);
    // The design's sample: about 31,000 steps and 4 days.
    expect(l.food!.shiftSteps).toBeGreaterThan(25_000);
    expect(l.food!.shiftSteps).toBeLessThan(37_000);
  });

  it('turns steps over plan into steps and days sooner', () => {
    const l = ledger(week(Array(7).fill(2000), [15_000, ...even.slice(1)]))!;
    expect(l.steps!.over).toBe(8000);
    const kcal = walkingKcal(93.2, 8000 * sampleModel.kmPerStep) * 0.86;
    expect(l.steps!.shiftDays).toBeCloseTo(shiftDays(sampleModel, sampleBody, 78, basis, -kcal)!, 6);
    expect(l.steps!.shiftDays).toBeLessThan(0);
    expect(l.netDays).toBeCloseTo(l.food!.shiftDays + l.steps!.shiftDays, 6);
  });

  it('is zero on plan: it explains a change, it never adds one', () => {
    const l = ledger(week(Array(7).fill(2000), even))!;
    expect(l.netDays).toBeCloseTo(0, 9);
    expect(l.netSteps).toBeCloseTo(0, 9);
  });

  it('skips days without a log instead of counting them as zero', () => {
    const l = ledger(week([2500, undefined, undefined, 300, undefined, 2500, undefined], even))!;
    expect(l.food).toMatchObject({ over: 1000, days: 2 });
  });

  it('only covers the seven days before today', () => {
    const days = [
      { date: addDays(TODAY, -9), kcal: 9000, steps: 1 },
      ...week(Array(7).fill(2000), even),
      { date: TODAY, kcal: 9000, steps: 30_000 },
    ];
    const l = ledger(days)!;
    expect(l).toMatchObject({ from: addDays(TODAY, -7), to: addDays(TODAY, -1) });
    expect(l.food!.over).toBe(0);
  });

  it('shows how long walking it in takes at 1,000 more steps a day', () => {
    const l = ledger(week([4000, ...Array(6).fill(2000)], even))!;
    const perDay = walkingKcal(93.2, 1000 * sampleModel.kmPerStep);
    expect(l.walkIn!.lo).toBeCloseTo(2000 / perDay, 6);
    expect(l.walkIn!.hi).toBeCloseTo(2000 / (perDay * 0.72), 6);
  });

  it('has nothing to walk in when under plan, and no debt is carried', () => {
    const l = ledger(week(Array(7).fill(1800), even))!;
    expect(l.food!.over).toBe(-1400);
    expect(l.food!.shiftDays).toBeLessThan(0);
    expect(l.walkIn).toBeNull();
  });

  it('shows only what there is a plan and data for', () => {
    expect(ledger(week(Array(7).fill(undefined), even))!.food).toBeNull();
    expect(ledger(week(Array(7).fill(2000), even), { steps: 7000 })!.food).toBeNull();
    expect(ledger(week(Array(7).fill(2000), even), { kcal: 2000 })!.steps).toBeNull();
    expect(ledger(week(Array(7).fill(2000), even), {})).toBeNull();
    expect(ledger([])).toBeNull();
    // Nothing to shift when the goal isn't reached anyway.
    expect(ledger(week(Array(7).fill(2000), even), plan, steadyBasis(2500, 3000))).toBeNull();
  });
});
