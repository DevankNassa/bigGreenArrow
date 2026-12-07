import type { Href } from 'expo-router';

import { DEFAULT_PREFERENCES, type StepsPreferences } from '@/data/preferences';
import type { StepsDemo } from '@/data/steps-context';
import { DEFAULT_TREND_SETTINGS, analyze, type Goal, type WeighIn } from '@/engine';
import {
  ACHIEVEMENTS,
  WALK_EFF,
  achievementStates,
  baseKcal,
  stepTotals,
  walkingKcal,
  type ActivityDay,
  type Body,
} from '@/engine/steps';
import { addDays, localIsoDate } from '@/lib/dates';

/** A state of the Steps screens, on sample data, and where to see it. */
export interface StepsScenario {
  key: string;
  label: string;
  route: Href;
  demo: StepsDemo;
}

/** A made-up person going from 96 to 78 kg. */
const BODY: Body = { heightCm: 180, ageYears: 40, sex: 'male' };
const KM_PER_STEP = 1 / 1400;
const WEEKS = 8;

const goal: Goal = { ...DEFAULT_PREFERENCES.goal, type: 'lose', targetKg: 78 };

/** Deterministic scatter between -1 and 1. */
const scatter = (i: number, salt: number) => Math.sin(i * 2.3 + salt) * 0.7 + Math.sin(i * 0.9 + salt * 2) * 0.3;

interface Life {
  /** Average calories and steps in each of the last eight weeks, oldest first. */
  kcal: readonly number[];
  steps: readonly number[];
  fromKg?: number;
  /** Extra eaten on single days, by days ago. */
  heavy?: Record<number, number>;
  /** Days ago without a food log. */
  unlogged?: readonly number[];
  partial?: readonly number[];
  weighIns?: number;
  logsFood?: boolean;
}

const STEADY: Life = {
  kcal: [2260, 2220, 2180, 2140, 2090, 2060, 2030, 2000],
  steps: [4200, 4800, 5400, 5900, 6300, 6700, 6900, 7100],
  heavy: { 4: 2000 },
  unlogged: [9],
  partial: [12],
};
/** The same without the heavy day. */
const EVEN: Life = { ...STEADY, heavy: {} };
const flat = (n: number) => Array.from({ length: WEEKS }, () => n);

/** Eight weeks lived day by day, so the weigh-ins follow from the food and the steps. */
function live(life: Life): { weighIns: WeighIn[]; days: ActivityDay[] } {
  const today = localIsoDate();
  const total = WEEKS * 7;
  const weighIns: WeighIn[] = [];
  const days: ActivityDay[] = [];
  let kg = life.fromKg ?? 96.2;
  for (let ago = total; ago >= 0; ago--) {
    const i = total - ago;
    const week = Math.min(WEEKS - 1, Math.floor(i / 7));
    const date = addDays(today, -ago);
    // Today is still going.
    const steps = ago === 0 ? 6140 : Math.max(0, Math.round(life.steps[week] * (1 + 0.22 * scatter(i, 1))));
    const eaten = Math.round(life.kcal[week] + 150 * scatter(i, 4) + (life.heavy?.[ago] ?? 0));
    const km = steps * KM_PER_STEP;
    const logs = life.logsFood !== false && ago > 0 && !life.unlogged?.includes(ago);
    days.push({ date, steps, km, ...(logs && { kcal: life.partial?.includes(ago) ? 540 : eaten }) });
    weighIns.push({
      id: `steps-demo-${i}`,
      timestamp: `${date}T07:00:00+00:00`,
      weightKg: Math.round((kg + 0.5 * scatter(i, 2)) * 10) / 10,
      source: 'manual',
      excluded: false,
    });
    kg += (eaten - baseKcal(kg, BODY) - WALK_EFF[1] * walkingKcal(kg, km)) / 7700;
  }
  return { weighIns: life.weighIns === undefined ? weighIns : weighIns.slice(-life.weighIns), days };
}

const base = (): StepsPreferences => ({
  ...DEFAULT_PREFERENCES.labs.steps,
  on: true,
  setUp: true,
  startDate: addDays(localIsoDate(), -34),
  countsCalories: false,
  stepPlan: 7000,
  heightCm: BODY.heightCm,
  birthYear: Number(localIsoDate().slice(0, 4)) - BODY.ageYears,
  sex: BODY.sex,
  country: 'IN',
});

/** Someone whose food app writes to Health, with a calorie plan. */
const COUNTING: Partial<StepsPreferences> = { countsCalories: true, caloriePlan: 2000 };

/** Achievements the sample has already earned. Celebrated, so only `unlock` still waits for its moment. */
function earned(demo: StepsDemo, unlock: readonly string[]): string[] {
  const today = localIsoDate();
  const { series } = analyze(demo.weighIns, demo.goal, demo.trend, today);
  const totals = stepTotals(demo.days, demo.prefs.startDate ?? today, today, series, KM_PER_STEP);
  return achievementStates(totals, demo.prefs.country, [])
    .filter((s) => s.done && !unlock.includes(s.achievement.id))
    .map((s) => s.achievement.id);
}

function scenario(
  key: string,
  label: string,
  route: Href,
  life: Life = STEADY,
  prefs: Partial<StepsPreferences> = {},
  over: Partial<StepsDemo> & { unlock?: readonly string[] } = {},
): StepsScenario {
  const { unlock = [], ...rest } = over;
  const demo: StepsDemo = {
    prefs: { ...base(), ...prefs },
    ...live(life),
    goal,
    trend: DEFAULT_TREND_SETTINGS,
    unit: 'kg',
    ...rest,
  };
  if (!prefs.celebrated) demo.prefs = { ...demo.prefs, celebrated: earned(demo, unlock) };
  return { key, label, route, demo };
}

/** Built when the demo screen opens, so dates are always up to date. */
export function stepsScenarios(): StepsScenario[] {
  const noPlan = { caloriePlan: undefined, stepPlan: undefined, foodLess: undefined };
  const stopped: Life = { ...EVEN, unlogged: Array.from({ length: 20 }, (_, i) => i + 1) };
  return [
    scenario('number', 'Steps', '/steps', EVEN),
    scenario('counting', 'Steps, counting calories', '/steps', EVEN, COUNTING),
    scenario('question', 'Steps, from before the setup', '/steps', EVEN, { setUp: undefined, countsCalories: undefined }),
    scenario('walked', 'Walked so far', '/steps/walked', EVEN),
    scenario('plates', 'Plates', '/steps/walked', EVEN, { view: 'plates' }),
    scenario('map', 'Time map', '/steps/map', EVEN),
    scenario('map-counting', 'Map, counting calories', '/steps/map', EVEN, COUNTING),
    scenario('choices', 'What changes it', '/steps/choices', EVEN),
    scenario('choices-less', 'Plan with less food', '/steps/choices', EVEN, { stepPlan: 9000, foodLess: 100 }),
    scenario('week', 'This week', '/steps/week'),
    scenario('week-counting', 'This week, counting', '/steps/week', STEADY, COUNTING),
    scenario('under', 'A lighter week', '/steps/week', { ...EVEN, kcal: flat(1850) }, COUNTING),
    scenario('drift', 'Off the plan', '/steps', { ...EVEN, kcal: flat(2300), steps: flat(4500) }, COUNTING),
    scenario('stopped', 'Stopped logging', '/steps', stopped, COUNTING),
    scenario('no-loss', 'Not losing', '/steps/choices', { ...EVEN, kcal: flat(2600), steps: flat(4500) }),
    scenario('slow', 'Behind the plan', '/steps', { ...EVEN, kcal: flat(2100), steps: flat(6200) }),
    scenario('reach', 'Out of reach', '/steps', { ...STEADY, kcal: flat(2330), steps: flat(5000), heavy: {} }, noPlan),
    scenario('too-little', 'Too little data', '/steps', { ...STEADY, weighIns: 10 }, { startDate: addDays(localIsoDate(), -3) }),
    scenario('rough', 'Three weeks in', '/steps', { ...STEADY, weighIns: 17, logsFood: false }),
    scenario('map-waiting', 'Map, before it can draw', '/steps/map', { ...STEADY, weighIns: 10 }, { startDate: addDays(localIsoDate(), -3) }),
    scenario('no-food', 'No food in Health', '/steps', { ...STEADY, logsFood: false }),
    scenario('no-food-map', 'Map, no food in Health', '/steps/map', { ...STEADY, logsFood: false }),
    scenario('no-steps', 'No steps', '/steps', STEADY, {}, { days: live(STEADY).days.map(({ date }) => ({ date })) }),
    scenario('no-profile', 'Not set up', '/steps', STEADY, {
      ...noPlan,
      heightCm: undefined,
      birthYear: undefined,
      sex: undefined,
      country: undefined,
    }),
    scenario('reached', 'Goal reached', '/steps', { ...STEADY, fromKg: 79, kcal: flat(1900) }),
    scenario('near', 'Almost there', '/steps/map', { ...STEADY, fromKg: 82.5 }),
    scenario('far', 'A long way', '/steps/map', { ...STEADY, fromKg: 140, kcal: flat(2400) }),
    scenario('gain', 'Gaining', '/steps', STEADY, {}, { goal: { ...goal, type: 'gain', targetKg: 100 } }),
    scenario('pounds', 'In pounds', '/steps/choices', STEADY, {}, { unit: 'lb' }),
    scenario('achievements', 'Achievements', '/steps/achievements'),
    scenario('planet', 'Planet', '/steps/planet'),
    scenario('unlock', 'Unlock', '/steps/unlocked', STEADY, {}, { unlock: ['total-100000'] }),
    scenario('unlocks', 'Unlock three', '/steps', STEADY, {}, { unlock: ['total-100000', 'planet-marathon', 'days-30'] }),
    scenario('all', 'All done', '/steps/achievements', STEADY, { celebrated: ACHIEVEMENTS.map((a) => a.id) }),
    scenario('setup', 'Setup', '/steps/setup', EVEN, { setUp: undefined }),
    scenario('labs', 'Labs settings', '/settings/labs'),
    scenario('labs-counting', 'Labs, counting calories', '/settings/labs', EVEN, COUNTING),
  ];
}
