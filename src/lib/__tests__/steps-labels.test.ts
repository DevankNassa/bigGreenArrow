import { ACHIEVEMENTS, achievementStates, type StepTotals } from '@/engine/steps';

import {
  aboutSteps,
  achievementName,
  achievementProgress,
  dayCount,
  grouped,
  kmText,
  monthYear,
  moreWeighIns,
  planetKmText,
  roundTogether,
  shiftText,
  shortDate,
  signedSteps,
  stepsLeft,
  timeLeft,
  twoLines,
  unlockLine,
} from '../steps-labels';

const months = (lo: number, mid: number, hi: number) => timeLeft({ lo: lo * 30.4, mid: mid * 30.4, hi: hi * 30.4 });
const steps = (lo: number, hi: number) => stepsLeft({ lo, mid: (lo + hi) / 2, hi });

describe('numbers', () => {
  it('group thousands and keep a real minus', () => {
    expect([0, 999, 1000, 206_400, 2_700_000, -3500].map(grouped)).toEqual(['0', '999', '1,000', '206,400', '2,700,000', '−3,500']);
    expect(grouped(-0.2)).toBe('0');
  });

  it('round a lot of steps', () => {
    expect([2_690_000, 996_000, 643_000, 8400].map(aboutSteps)).toEqual(['2.7 million', '1.0 million', '640,000', '8,000']);
  });

  it('sign what moved', () => {
    expect([31_000, -3500, 0, -0.2].map(signedSteps)).toEqual(['+31,000', '−3,500', '0', '0']);
  });

  it('round what is added up together, so the sum holds', () => {
    expect(roundTogether([31_180, -3580])).toEqual([31_000, -3500]); // the design's week
    expect(roundTogether([27_400, -760])).toEqual([27_400, -800]);
    expect(roundTogether([640, -37])).toEqual([640, -40]);
    expect(roundTogether([27_600, 0])).toEqual([27_500, 0]);
    expect(roundTogether([0, -0.1])).toEqual([0, 0]);
  });
});

describe('ranges', () => {
  it('match the design', () => {
    expect(steps(2_300_000, 2_740_000)).toBe('2.3–2.7 million');
    expect(months(10.7, 11.7, 12.9)).toBe('11–13 months');
  });

  it('mix units, or leave the end open', () => {
    expect(steps(840_000, 1_200_000)).toBe('840,000–1.2 million');
    expect(steps(640_000, 760_000)).toBe('640,000–760,000');
    expect(steps(2_300_000, Infinity)).toBe('from 2.3 million');
    expect(months(11, 20, Infinity)).toBe('from 11 months');
    expect(timeLeft({ lo: 0, mid: 20, hi: Infinity })).toBe('from 1 week');
  });

  it('use weeks when near and years when far', () => {
    expect(timeLeft({ lo: 33, mid: 40, hi: 50 })).toBe('5–7 weeks');
    expect(months(50, 60, 80)).toBe('4–7 years');
  });

  it('never show one exact number', () => {
    expect(months(11.1, 11.2, 11.4)).toBe('11–12 months');
    expect(months(10.8, 10.9, 11.2)).toBe('10–12 months');
    expect(months(12, 12, 12)).toMatch(/^\d+–\d+ months$/);
    expect(timeLeft({ lo: 0, mid: 1, hi: 2 })).toBe('0–1 weeks');
  });
});

describe('dates and days', () => {
  it('read like the design', () => {
    expect(monthYear('2027-11-18')).toBe('Nov 2027');
    expect(shortDate('2026-12-01')).toBe('1 Dec 2026');
    expect(dayCount(4.45)).toBe('4.5 days');
    expect(dayCount(1)).toBe('1 day');
    expect(dayCount(43.2)).toBe('43 days');
    expect(shiftText(4)).toBe('4 days later');
    expect(shiftText(-1.5)).toBe('1.5 days sooner');
    expect(shiftText(0.01)).toBe('No change');
    expect(moreWeighIns(4)).toBe('Four more weigh-ins');
    expect(moreWeighIns(1)).toBe('One more weigh-in');
  });
});

describe('distances', () => {
  it('keep a decimal only where it matters', () => {
    expect([42.195, 82, 148.4, 193.3, 3474.8, 40_075].map(kmText)).toEqual(['42.2 km', '82 km', '148 km', '193 km', '3,475 km', '40,075 km']);
  });

  it('name the country, or ask for it', () => {
    expect(planetKmText('country', 3214, 'IN')).toBe('3,214 km (India)');
    expect(planetKmText('country', null, undefined)).toBe('Set your country in Labs');
    expect(planetKmText('suez', 193.3, 'IN')).toBe('193 km');
  });
});

describe('achievements', () => {
  const totals: StepTotals = {
    steps: 206_400,
    km: 148,
    kcal: 6990,
    kilos: 0.9,
    today: 0,
    week: 0,
    bestDay: 7600,
    daysAtLeast: () => 31,
    any: true,
  };
  const states = achievementStates(totals, undefined, []);
  const line = (id: string) => achievementProgress(states.find((s) => s.achievement.id === id)!);

  it('all have a name, a progress line and an unlock line', () => {
    for (const s of states) {
      for (const text of [achievementName(s.achievement), achievementProgress(s), unlockLine(s)]) {
        expect(text).toBeTruthy();
        expect(text).not.toMatch(/undefined|NaN|null/);
      }
      expect(twoLines(achievementName(s.achievement)).length).toBeLessThanOrEqual(2);
    }
    expect(new Set(ACHIEVEMENTS.map(achievementName)).size).toBe(30);
  });

  it('say how far along they are, like the design', () => {
    expect(line('total-100000')).toBe('Done');
    expect(line('planet-marathon')).toBe('Done, 42.2 km');
    expect(line('kilos-1')).toBe('6,990 of 7,700 calories');
    expect(line('total-500000')).toBe('206,400 of 500,000 steps');
    expect(line('days-50')).toBe('31 of 50. No streak needed.');
    expect(line('first-10000')).toBe('Keep walking'); // hidden
    expect(line('planet-country')).toBe('Set your country in Labs');
  });

  it('split headlines in two', () => {
    expect(twoLines('Half a million')).toEqual(['Half a', 'million']);
    expect(twoLines('Suez Canal')).toEqual(['Suez', 'Canal']);
    expect(twoLines('50 days over 5,000')).toEqual(['50 days', 'over 5,000']);
  });
});
