import { SAMPLE_KM_PER_STEP, TODAY, sampleBody, simulate } from '../__fixtures__/steps';
import { addDays } from '../__fixtures__/weigh-ins';
import {
  MAX_BURN_OFFSET_KCAL,
  inferredKcal,
  learn,
  loggedKcal,
  slopeSdKcal,
  stillLogging,
  type BurnModel,
  type LearnInput,
} from '../steps';

/** `days` of history ending yesterday, learned today. */
function learnFrom(
  days: number,
  opts: Partial<Parameters<typeof simulate>[0]> & { learn?: Partial<LearnInput>; drop?: (i: number) => boolean } = {},
) {
  const { learn: extra, drop, ...sim } = opts;
  const { series, days: activity } = simulate({
    start: addDays(TODAY, -days),
    days,
    fromKg: 94,
    kcal: () => 2000,
    steps: () => 7000,
    ...sim,
  });
  const kept = drop ? series.filter((_, i) => !drop(i)) : series;
  return learn({
    daily: kept,
    trendKg: kept[kept.length - 1].trendKg,
    days: activity,
    body: sampleBody,
    today: TODAY,
    useIntake: true,
    ...extra,
  });
}

function model(r: ReturnType<typeof learn>): BurnModel {
  if (r.status !== 'ok') throw new Error(r.status);
  return r.model;
}

describe('slope uncertainty', () => {
  const range = (n: number) => Array.from({ length: n }, (_, i) => i);

  it('is 7700 · 0.7 · √(12 / n³) for a weigh-in a day', () => {
    for (const n of [21, 28, 56]) {
      const rough = 7700 * 0.7 * Math.sqrt(12 / n ** 3);
      expect(slopeSdKcal(range(n)) / rough).toBeGreaterThan(0.99);
      expect(slopeSdKcal(range(n)) / rough).toBeLessThan(1.01);
    }
  });

  it('is wider with gaps', () => {
    const everyThird = range(28).filter((d) => d % 3 === 0);
    expect(slopeSdKcal(everyThird)).toBeGreaterThan(slopeSdKcal(range(28)) * 1.4);
  });
});

describe('too little data', () => {
  it('waits for 14 days with a weigh-in', () => {
    expect(learnFrom(13)).toEqual({ status: 'too_little', weighIns: 13, needed: 14 });
    expect(learnFrom(10)).toMatchObject({ weighIns: 10 });
    expect(learnFrom(14).status).toBe('ok');
  });

  it('only counts recent weigh-ins', () => {
    const r = learnFrom(120, { drop: (i) => i >= 70 }); // nothing in the last 50 days
    expect(r).toMatchObject({ status: 'too_little', weighIns: 5 });
  });

  it('handles no weigh-ins at all', () => {
    const r = learn({ daily: [], trendKg: 0, days: [], body: sampleBody, today: TODAY, useIntake: true });
    expect(r).toEqual({ status: 'too_little', weighIns: 0, needed: 14 });
  });
});

describe('with food logged', () => {
  it('learns a real burn above or below the formula', () => {
    for (const truthOffset of [-200, 150]) {
      const m = model(learnFrom(56, { truthOffset }));
      expect(m.logged).toBe(true);
      // Pulled a little toward zero, but most of the way there.
      expect(m.offset[1] / truthOffset).toBeGreaterThan(0.85);
      expect(m.offset[1] / truthOffset).toBeLessThanOrEqual(1.02);
    }
  });

  it('finds almost no offset when the formula is right, even with scale noise', () => {
    expect(Math.abs(model(learnFrom(56, { noiseKg: 0.6 })).offset[1])).toBeLessThan(60);
  });

  it('trusts two weeks less than eight', () => {
    const short = model(learnFrom(16, { truthOffset: 200 }));
    const long = model(learnFrom(56, { truthOffset: 200 }));
    expect(short.offset[1]).toBeLessThan(long.offset[1]);
    expect(short.sdKcal).toBeGreaterThan(long.sdKcal);
    // Rough at 3 weeks, settled at 8.
    expect(model(learnFrom(21)).sdKcal).toBeGreaterThan(100);
    expect(long.sdKcal).toBeLessThan(60);
  });

  it('learns steady under-logging as a lower burn, so the forecast still fits', () => {
    // Really eats 2,100 and writes down 1,900.
    const { series, days } = simulate({ start: addDays(TODAY, -56), days: 56, fromKg: 94, kcal: () => 2100, steps: () => 7000 });
    const m = model(
      learn({
        daily: series,
        trendKg: series[55].trendKg,
        days: days.map((d) => ({ ...d, kcal: 1900 })),
        body: sampleBody,
        today: TODAY,
        useIntake: true,
      }),
    );
    expect(m.now.kcal[1]).toBe(1900);
    expect(m.offset[1]).toBeLessThan(-150);
  });

  it('skips days without a log and partly logged days, never counting them as zero', () => {
    expect(loggedKcal({ date: TODAY })).toBeNull();
    expect(loggedKcal({ date: TODAY, kcal: 0 })).toBeNull();
    expect(loggedKcal({ date: TODAY, kcal: 799 })).toBeNull();
    expect(loggedKcal({ date: TODAY, kcal: 800 })).toBe(800);

    const { series, days } = simulate({ start: addDays(TODAY, -56), days: 56, fromKg: 94, kcal: () => 2000, steps: () => 7000 });
    const patchy = days.map((d, i) => (i % 4 === 1 ? { ...d, kcal: undefined } : i % 4 === 2 && i > 28 && i < 42 ? { ...d, kcal: 300 } : d));
    const input = { daily: series, trendKg: 93, body: sampleBody, today: TODAY, useIntake: true };
    const m = model(learn({ ...input, days: patchy }));
    expect(m.now.kcal[1]).toBeCloseTo(2000);
    expect(Math.abs(m.offset[1])).toBeLessThan(30);
    expect(m.sdKcal).toBeGreaterThan(model(learn({ ...input, days })).sdKcal);
  });

  it('ignores today, which is not over', () => {
    const { series, days } = simulate({ start: addDays(TODAY, -40), days: 41, fromKg: 94, kcal: (i) => (i === 40 ? 900 : 2000), steps: (i) => (i === 40 ? 50 : 7000) });
    const m = model(learn({ daily: series, trendKg: 92, days, body: sampleBody, today: TODAY, useIntake: true }));
    expect(m.now).toEqual({ kcal: [2000, 2000, 2000], steps: 7000 });
  });

  it('caps the offset, so duplicated food logs cannot run away with it', () => {
    const { series, days } = simulate({ start: addDays(TODAY, -56), days: 56, fromKg: 94, kcal: () => 2000, steps: () => 7000 });
    const doubled = days.map((d) => ({ ...d, kcal: d.kcal! * 2 }));
    const m = model(learn({ daily: series, trendKg: 92, days: doubled, body: sampleBody, today: TODAY, useIntake: true }));
    expect(m.offset[1]).toBe(MAX_BURN_OFFSET_KCAL);
  });
});

describe('without food logged', () => {
  const noLogs = { learn: { useIntake: false } };

  it('reads what was eaten off the slope', () => {
    const m = model(learnFrom(56, noLogs));
    expect(m.logged).toBe(false);
    expect(m.offset).toEqual([0, 0, 0]);
    expect(Math.abs(m.now.kcal[1] - 2000)).toBeLessThan(25);
  });

  it('is pulled toward the plan while the slope is still noisy', () => {
    const inferred = model(learnFrom(14, noLogs)).now.kcal[1];
    const pulled = model(learnFrom(14, { learn: { useIntake: false, planKcal: 1700 } })).now.kcal[1];
    expect(pulled).toBeLessThan(inferred);
    expect(pulled).toBeGreaterThan(1700);
  });

  it('is used when too few days are logged, or calories are switched off', () => {
    const { series, days } = simulate({ start: addDays(TODAY, -56), days: 56, fromKg: 94, kcal: () => 2000, steps: () => 7000 });
    const few = days.map((d, i) => (i % 3 === 0 ? d : { ...d, kcal: undefined }));
    const input = { daily: series, trendKg: 92, body: sampleBody, today: TODAY };
    expect(model(learn({ ...input, days: few, useIntake: true })).logged).toBe(false);
    expect(model(learn({ ...input, days, useIntake: false })).logged).toBe(false);
  });

  it('falls back to the weight once logging stops, even after weeks of logs', () => {
    const { series, days } = simulate({ start: addDays(TODAY, -56), days: 56, fromKg: 94, kcal: () => 2000, steps: () => 7000 });
    const input = { daily: series, trendKg: 92, body: sampleBody, today: TODAY, useIntake: true };
    // Logged for six weeks, then nothing for the last two.
    const stopped = days.map((d, i) => (i < 42 ? d : { ...d, kcal: undefined }));
    // Or only a meal here and there lately, which would read as eating far too little.
    const patchy = days.map((d, i) => (i < 42 ? d : { ...d, kcal: i % 4 === 0 ? 900 : undefined }));
    for (const logs of [stopped, patchy]) {
      const m = model(learn({ ...input, days: logs }));
      expect(m.logged).toBe(false);
      expect(Math.abs(m.now.kcal[1] - 2000)).toBeLessThan(40);
    }
    expect(stillLogging(days.slice(0, 55), TODAY)).toBe(true);
    expect(stillLogging(stopped.slice(0, 55), TODAY)).toBe(false);
  });

  it('infers one week for the trail from the weeks around it', () => {
    const { series, days } = simulate({ start: addDays(TODAY, -40), days: 40, fromKg: 94, kcal: () => 2100, steps: () => 6000 });
    const kcal = inferredKcal(series, days, sampleBody, SAMPLE_KM_PER_STEP, addDays(TODAY, -1))!;
    expect(Math.abs(kcal - 2100)).toBeLessThan(30);
    expect(inferredKcal(series.slice(-5), days, sampleBody, SAMPLE_KM_PER_STEP, addDays(TODAY, -1))).toBeNull();
  });
});
