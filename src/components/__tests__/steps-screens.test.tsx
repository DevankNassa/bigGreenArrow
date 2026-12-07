import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { ReactElement } from 'react';

import HomeScreen from '@/app/index';
import SettingsScreen from '@/app/settings/index';
import LabsScreen from '@/app/settings/labs';
import AchievementsScreen from '@/app/steps/achievements';
import ChoicesScreen from '@/app/steps/choices';
import StepsScreen from '@/app/steps/index';
import MapScreen from '@/app/steps/map';
import PlanetScreen from '@/app/steps/planet';
import SetupScreen from '@/app/steps/setup';
import UnlockedScreen from '@/app/steps/unlocked';
import WalkedScreen from '@/app/steps/walked';
import WeekScreen from '@/app/steps/week';
import { DEFAULT_PREFERENCES, type Preferences } from '@/data/preferences';
import { StepsProvider, useSteps, type StepsData, type StepsDemo } from '@/data/steps-context';
import { stepsScenarios } from '@/demo/steps-scenarios';
import type { WeighIn } from '@/engine';
import { addDays, localIsoDate } from '@/lib/dates';

jest.mock('expo-haptics');
jest.mock('@/global.css', () => ({}));
jest.mock('@/components/live-app-icon', () => ({ canUseLiveIcon: false }));
jest.mock('@/lib/export-data', () => ({ shareWeighInsCsv: jest.fn() }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) };
});
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  useIsFocused: () => true,
  Redirect: ({ href }: { href: string }) => `redirect:${href}`,
  Link: () => null,
}));
const mockAdapter = { requestAccess: jest.fn(async () => true), readDays: jest.fn(async () => []), openSettings: jest.fn() };
let mockHasAdapter = true;
jest.mock('@/health/activity', () => ({
  get activityAdapter() {
    return mockHasAdapter ? mockAdapter : null;
  },
}));
jest.mock('@/health/adapter', () => ({ healthAdapter: null }));

let mockPreferences: Preferences;
let mockWeighIns: WeighIn[];
const mockPatch = jest.fn(async () => undefined);
jest.mock('@/data/data-context', () => ({
  useData: () => ({
    weighIns: mockWeighIns,
    preferences: mockPreferences,
    healthSync: { name: 'Apple Health', available: true, syncing: false, error: null },
    patchSteps: mockPatch,
    setPreference: jest.fn(),
    deleteAllData: jest.fn(),
  }),
}));

const today = localIsoDate();
const weighIns = (n: number): WeighIn[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `w${i}`,
    timestamp: `${addDays(today, i - n + 1)}T07:00:00+00:00`,
    weightKg: 96 - i * 0.07,
    source: 'manual',
    excluded: false,
  }));

let steps: StepsData;
function Probe() {
  // eslint-disable-next-line react-hooks/globals -- the test drives the provider like a screen would
  steps = useSteps();
  return null;
}

let screen: ReactTestRenderer;
async function show(element: ReactElement, demo?: StepsDemo) {
  await act(async () => {
    screen = create(
      <StepsProvider>
        <Probe />
      </StepsProvider>,
    );
  });
  if (demo) await act(async () => steps.startDemo(demo));
  await act(async () => {
    screen.update(
      <StepsProvider>
        <Probe />
        {element}
      </StepsProvider>,
    );
  });
  // Charts draw once they know their width.
  await act(async () => {
    for (const node of screen.root.findAll((n) => typeof n.type === 'string' && n.props.onLayout)) {
      node.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 346, height: 290 } } });
    }
  });
}

function texts(node: unknown): string[] {
  if (node === null || node === undefined) return [];
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return node.flatMap(texts);
  return texts((node as { children?: unknown }).children);
}
const shown = () => texts(screen.toJSON()).join(' ');
/** Every path, label and text drawn, to look for numbers that aren't. */
const drawn = () => JSON.stringify(screen.toJSON());
const press = (label: string | RegExp) =>
  act(async () => {
    const matches = (v: unknown) => typeof v === 'string' && (typeof label === 'string' ? v === label : label.test(v));
    const node = screen.root.find(
      (n) => typeof n.type !== 'string' && n.props.onPress && (matches(n.props.accessibilityLabel) || matches(n.props.label)),
    );
    await node.props.onPress();
  });

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
  jest.clearAllMocks();
  mockHasAdapter = true;
  mockWeighIns = weighIns(30);
  mockPreferences = {
    ...DEFAULT_PREFERENCES,
    onboarded: true,
    goal: { ...DEFAULT_PREFERENCES.goal, targetKg: 78 },
  };
});
afterEach(async () => {
  await act(async () => screen.unmount());
  jest.useRealTimers();
});

const SCREENS: Record<string, ReactElement> = {
  '/steps': <StepsScreen />,
  '/steps/map': <MapScreen />,
  '/steps/choices': <ChoicesScreen />,
  '/steps/week': <WeekScreen />,
  '/steps/walked': <WalkedScreen />,
  '/steps/setup': <SetupScreen />,
  '/steps/achievements': <AchievementsScreen />,
  '/steps/planet': <PlanetScreen />,
  '/steps/unlocked': <UnlockedScreen />,
  '/settings/labs': <LabsScreen />,
};

describe('every Steps state on sample data', () => {
  const all = stepsScenarios().flatMap((s) => (['light', 'dark'] as const).map((scheme) => [s.label, scheme, s] as const));

  test.each(all)('%s, %s', async (_label, scheme, s) => {
    await show(SCREENS[s.route as string], { ...s.demo, scheme });
    expect(shown()).not.toMatch(/^redirect:|NaN|undefined|Infinity|\bnull\b/);
    expect(drawn()).not.toMatch(/NaN|Infinity/);
    expect(shown().length).toBeGreaterThan(10);
  });

  test.each(stepsScenarios().map((s) => [s.label, s] as const))('%s: no other screen breaks on it', async (_label, s) => {
    for (const [route, element] of Object.entries(SCREENS)) {
      if (route === '/steps/unlocked') continue;
      await show(element, s.demo);
      expect(drawn()).not.toMatch(/NaN|Infinity/);
      await act(async () => screen.unmount());
    }
  });
});

const demo = (key: string) => stepsScenarios().find((s) => s.key === key)!.demo;

describe('Steps', () => {
  it('shows today against the goal, and the month on the plan', async () => {
    await show(<StepsScreen />, demo('number'));
    expect(shown()).toContain('6,140');
    expect(shown()).toContain('/ 7,000');
    expect(shown()).toContain('860 to go');
    expect(shown()).toMatch(/Your goal · 78 kg [A-Z]{3} \d{4}/);
    expect(shown()).toMatch(/Your plan: 7,000 steps a day, food as now\. Could be \w{3} \d{4} to \w{3} \d{4}\./);
    await press('See what changes it');
    expect(mockRouter.push).toHaveBeenCalledWith('/steps/choices');
  });

  it('never shows a calorie number to someone who doesn’t count them, and says it needs none', async () => {
    for (const element of [<StepsScreen key="s" />, <MapScreen key="m" />, <ChoicesScreen key="c" />, <WeekScreen key="w" />, <WalkedScreen key="k" />]) {
      await show(element, demo('number'));
      expect(shown()).not.toMatch(/\d calories|calories a day|calorie plan|kcal/i);
      expect(drawn()).not.toMatch(/CALORIES/);
      await act(async () => screen.unmount());
    }
    await show(<StepsScreen />, demo('number'));
    expect(shown()).toContain('Works without calorie data: what you eat is read from your weigh-ins.');
  });

  it('talks calories to someone who counts them', async () => {
    await show(<StepsScreen />, demo('counting'));
    expect(shown()).toContain('Your plan: 7,000 steps and 2,000 calories a day');
    expect(shown()).not.toContain('Works without calorie data');
  });

  it('falls back to the weigh-ins when logging stops, and when there is no food at all', async () => {
    for (const key of ['stopped', 'no-food']) {
      await show(<StepsScreen />, demo(key));
      expect(shown()).toMatch(/Your plan: 7,000 steps a day, food as now\. Could be/);
      expect(shown()).toContain('Works without calorie data');
      expect(shown()).not.toMatch(/\d calories|calories a day/i);
      await act(async () => screen.unmount());
    }
  });

  it('asks whether you count calories, once, if it never asked', async () => {
    await show(<StepsScreen />, demo('question'));
    expect(shown()).toContain('Do you count calories?');
    await press('No, I just eat');
    expect(steps.prefs.countsCalories).toBe(false);
    expect(shown()).not.toContain('Do you count calories?');
    expect(shown()).toContain('food as now');
  });

  it('gives no month with too little data, and says how many weigh-ins it needs', async () => {
    await show(<StepsScreen />, demo('too-little'));
    expect(shown()).toContain('FOUR MORE WEIGH-INS');
    expect(shown()).not.toContain('See what changes it');
  });

  it('always has the time map, which says what it waits for until it can draw', async () => {
    await show(<StepsScreen />, demo('too-little'));
    await press('Time map');
    expect(mockRouter.push).toHaveBeenCalledWith('/steps/map');
    await act(async () => screen.unmount());
    await show(<MapScreen />, demo('too-little'));
    expect(shown()).toContain('The map draws itself after four more weigh-ins.');
    await press('+ Log weight');
    expect(mockRouter.push).toHaveBeenCalledWith('/log');
    await act(async () => screen.unmount());
    await show(<MapScreen />, demo('no-profile'));
    expect(shown()).toContain('height, year born and sex');
    await press('Finish setting up');
    expect(mockRouter.push).toHaveBeenCalledWith('/steps/setup');
  });

  it('asks to check permissions when there are no steps at all', async () => {
    await show(<StepsScreen />, demo('no-steps'));
    expect(shown()).toContain('No steps yet, check permissions');
    await press('Open Health');
    expect(mockAdapter.openSettings).toHaveBeenCalled();
  });

  it('shows steps and achievements but no forecast when gaining', async () => {
    await show(<StepsScreen />, demo('gain'));
    expect(shown()).toContain('Today');
    expect(shown()).toContain('Achievements');
    expect(shown()).not.toMatch(/Your goal|See what changes it/);
  });

  it('opens the unlock moment once there is one', async () => {
    const wait = () => act(async () => void jest.advanceTimersByTime(1000));
    await show(<StepsScreen />, demo('number'));
    await wait();
    expect(mockRouter.push).not.toHaveBeenCalledWith('/steps/unlocked');
    await act(async () => screen.unmount());
    await show(<StepsScreen />, demo('unlocks'));
    await wait();
    expect(mockRouter.push).toHaveBeenCalledWith('/steps/unlocked');
  });
});

describe('walked so far', () => {
  it('switches to plates and remembers it', async () => {
    await show(<WalkedScreen />, demo('walked'));
    expect(shown()).toContain('kg of walking energy');
    await press('Show as plates');
    expect(shown()).toContain('Kilos walked off');
    expect(steps.prefs.view).toBe('plates');
    await press('Show as a number');
    expect(steps.prefs.view).toBe('number');
  });
});

describe('what changes it', () => {
  it('lists choices against now, and a tap makes one the plan', async () => {
    await show(<ChoicesScreen />, demo('choices'));
    expect(shown()).toContain('As now');
    expect(shown()).toMatch(/Walk 8,000 a day/);
    expect(shown()).toMatch(/Eat 100 less a day/);
    expect(shown()).toMatch(/\d+ (weeks|months) sooner/);
    expect(shown()).toContain('YOUR PLAN');
    await press(/^Walk 8,000 a day/);
    expect(steps.prefs.stepPlan).toBe(8000);
    expect(steps.prefs.foodLess).toBe(0);
    await press(/^Eat 100 less a day/);
    expect(steps.prefs.foodLess).toBe(100);
    expect(steps.prefs.caloriePlan).toBeUndefined();
  });

  it('plans in calories for someone who counts them', async () => {
    await show(<ChoicesScreen />, demo('counting'));
    expect(shown()).toMatch(/Eat 100 fewer calories a day/);
    await press(/^Eat 100 fewer calories a day/);
    const forecast = steps.overview!.forecast;
    if (forecast.status !== 'ok') throw new Error(forecast.status);
    expect(steps.prefs.caloriePlan).toBe(Math.round((forecast.model.now.kcal[1] - 100) / 10) * 10);
  });
});

describe('this week', () => {
  it('shows each day against the goal and what the week did', async () => {
    await show(<WeekScreen />, demo('week'));
    expect(shown()).toContain('Dashed line: your 7,000 a day');
    expect(shown()).toMatch(/On track|sooner|later/);
    expect(shown()).toMatch(/Finish date [A-Z][a-z]{2} \d{4}/);
    expect(shown()).not.toMatch(/over plan|under plan/);
  });

  it('adds food only for someone who counts it', async () => {
    await show(<WeekScreen />, demo('week-counting'));
    expect(shown()).toMatch(/(over|under) plan/);
  });
});

describe('the setup', () => {
  const type = (label: string, text: string) =>
    act(async () => screen.root.find((n) => typeof n.type !== 'string' && n.props.accessibilityLabel === label && n.props.onChangeText).props.onChangeText(text));

  it('goes from what it is to a daily goal, asking Health only for what it reads', async () => {
    mockWeighIns = weighIns(30);
    await show(<SetupScreen />);
    expect(shown()).toContain('STEP 1 OF 5');
    await press('Set it up');
    await type('Height, cm', '180');
    await type('Year born', String(Number(today.slice(0, 4)) - 10));
    await press('Next');
    expect(shown()).toContain('The estimate is for adults.');
    await type('Year born', '1986');
    await press('Next');
    expect(shown()).toContain('Pick female or male.');
    await act(async () => screen.root.find((n) => typeof n.type !== 'string' && n.props.accessibilityLabel === 'Sex' && n.props.onChange).props.onChange('female'));
    await press('Next');
    expect(mockPatch).toHaveBeenCalledWith({ heightCm: 180, birthYear: 1986, sex: 'female' });
    expect(shown()).toContain('DO YOU COUNT CALORIES');
    await press('Next');
    expect(shown()).toMatch(/Calories eaten\s+Not asked/);
    await press('Continue to Health');
    expect(mockPatch).toHaveBeenCalledWith({ countsCalories: false });
    expect(mockAdapter.requestAccess).toHaveBeenCalledWith(false);
    expect(mockPatch).toHaveBeenCalledWith({ on: true, startDate: today });
    expect(shown()).toContain('STEP 5 OF 5');
    await press('Done');
    expect(mockPatch).toHaveBeenLastCalledWith({ stepPlan: 8000, setUp: true, inviteDismissed: true });
    expect(mockRouter.replace).toHaveBeenCalledWith('/steps');
  });

  it('asks Health for calories eaten only for someone who counts them', async () => {
    await show(<SetupScreen />, demo('setup'));
    await press('Set it up');
    await press('Next');
    await press(/^Yes, an app logs my food/);
    await press('Next');
    expect(shown()).toMatch(/Calories eaten\s+Read/);
    await press('Continue to Health');
    expect(steps.prefs.countsCalories).toBe(true);
    expect(mockAdapter.requestAccess).toHaveBeenCalledWith(true);
  });

  it('shows what the daily goal means once there is a forecast', async () => {
    await show(<SetupScreen />, demo('setup'));
    await press('Set it up');
    await press('Next');
    await press('Next');
    await press('Continue to Health');
    expect(shown()).toMatch(/78 KG IN [A-Z]{3} \d{4}|78 kg in [A-Z][a-z]{2} \d{4}/i);
    await press('10k');
    expect(shown()).toMatch(/sooner than walking as now/);
    await press('Done');
    expect(steps.prefs.stepPlan).toBe(10000);
    expect(steps.prefs.setUp).toBe(true);
  });
});

describe('the unlock moment', () => {
  it('shows each once, in turn, and records it', async () => {
    const d = demo('unlocks');
    const before = d.prefs.celebrated.length;
    await show(<UnlockedScreen />, d);
    expect(steps.prefs.celebrated).toHaveLength(before + 1);
    const next = () => press2('Keep walking');
    await next();
    await next();
    expect(steps.prefs.celebrated).toHaveLength(before + 3);
    expect(new Set(steps.prefs.celebrated).size).toBe(before + 3);
    expect(mockRouter.back).not.toHaveBeenCalled();
    await next();
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('can be closed, which counts the rest as shown', async () => {
    const d = demo('unlocks');
    await show(<UnlockedScreen />, d);
    await press('Close');
    expect(steps.prefs.celebrated).toHaveLength(d.prefs.celebrated.length + 3);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  const press2 = (text: string) =>
    act(async () => {
      const node = screen.root.find((n) => typeof n.type !== 'string' && n.props.onPress && texts2(n).includes(text));
      await node.props.onPress();
    });
  const texts2 = (n: { findAll: ReactTestRenderer['root']['findAll'] }) =>
    n.findAll((c) => typeof c.type === 'string' && typeof c.props.children === 'string').map((c) => c.props.children as string);
});

describe('the time map', () => {
  const map = () => screen.root.find((n) => typeof n.type === 'string' && /^Map of steps a day/.test(n.props.accessibilityLabel ?? ''));
  const label = () => map().props.accessibilityLabel as string;
  const touch = (x: number, y: number) => ({ nativeEvent: { pageX: x, pageY: y, locationX: x, locationY: y } });

  it('moves the plan by dragging, up for less food and right for more steps, never past too little food', async () => {
    await show(<MapScreen />, demo('map'));
    expect(label()).toContain('Chosen: 7,000 steps a day, food as now');
    await act(async () => map().props.onResponderGrant(touch(200, 150)));
    expect(label()).not.toContain('Chosen: 7,000 steps a day, food as now');
    await act(async () => map().props.onResponderMove(touch(2000, -2000)));
    await act(async () => map().props.onResponderRelease());
    expect(label()).toMatch(/Chosen: [\d,]+ steps a day, \d+ less food/);
    // Nothing is stored until asked.
    expect(steps.prefs.stepPlan).toBe(7000);
    expect(steps.prefs.foodLess).toBeUndefined();
    await press('Make this my plan');
    const forecast = steps.overview!.forecast;
    if (forecast.status !== 'ok') throw new Error(forecast.status);
    expect(steps.prefs.stepPlan).toBeGreaterThan(7000);
    expect(steps.prefs.foodLess).toBeGreaterThan(0);
    expect(steps.prefs.caloriePlan).toBeUndefined();
    // The plan stops at the floor.
    expect(forecast.model.now.kcal[1] - steps.prefs.foodLess!).toBeGreaterThanOrEqual(forecast.floorKcal - 10);
  });

  it('plans in calories, never below the floor, for someone who counts them', async () => {
    await show(<MapScreen />, demo('map-counting'));
    expect(label()).toContain('Chosen: 7,000 steps and 2,000 calories a day');
    await act(async () => map().props.onResponderGrant(touch(200, 150)));
    await act(async () => map().props.onResponderMove(touch(200, -2000)));
    await act(async () => map().props.onResponderRelease());
    await press('Make this my plan');
    const forecast = steps.overview!.forecast;
    if (forecast.status !== 'ok') throw new Error(forecast.status);
    expect(steps.prefs.caloriePlan).toBeGreaterThanOrEqual(forecast.floorKcal);
    expect(steps.prefs.caloriePlan).toBeLessThan(forecast.floorKcal + 10);
  });

  it('can be moved without dragging', async () => {
    await show(<MapScreen />, demo('map'));
    const stepper = (name: string) => screen.root.find((n) => typeof n.type === 'string' && n.props.accessibilityLabel === name);
    await act(async () => stepper('Food a day').props.onAccessibilityAction({ nativeEvent: { actionName: 'decrement' } }));
    expect(label()).toContain('50 less food');
    await act(async () => stepper('Steps a day').props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } }));
    expect(label()).toContain('7,500 steps a day');
    await press('My plan');
    expect(label()).toContain('Chosen: 7,000 steps a day, food as now');
  });

  it('names its colors and words without calories for someone who doesn’t count them', async () => {
    await show(<MapScreen />, demo('map'));
    expect(shown()).toContain('Months to 78 kg');
    expect(drawn()).toContain('FOOD AS NOW');
    expect(drawn()).toContain('TOO LITTLE FOOD');
    expect(drawn()).not.toMatch(/CALORIES/);
  });
});

describe('Labs settings', () => {
  const type = (text: string) =>
    act(async () => screen.root.find((n) => typeof n.type !== 'string' && n.props.onChangeText && n.props.onSubmitEditing).props.onChangeText(text));

  it('refuses a plan below the floor', async () => {
    await show(<LabsScreen />, demo('labs-counting'));
    await press(/^Calorie plan a day/);
    await type('1100');
    await press('Save');
    expect(shown()).toContain('Talk to a doctor before going lower.');
    expect(steps.prefs.caloriePlan).toBe(2000);
    await type('1900');
    await press('Save');
    expect(steps.prefs.caloriePlan).toBe(1900);
  });

  it('is for adults', async () => {
    await show(<LabsScreen />, demo('labs'));
    await press(/^Year born/);
    await type(String(Number(today.slice(0, 4)) - 10));
    await press('Save');
    expect(shown()).toContain('The calorie estimate is for adults.');
  });

  it('plans food without calories for someone who doesn’t count them', async () => {
    await show(<LabsScreen />, demo('labs'));
    expect(shown()).not.toContain('Calorie plan');
    expect(shown()).toMatch(/Food\s+As now/);
  });

  const toggle = () =>
    screen.root.find((n) => typeof n.type !== 'string' && n.props.accessibilityLabel === 'Steps to goal' && n.props.onValueChange);

  it('sends a first switch-on to the setup, and asks Health nothing yet', async () => {
    await show(<LabsScreen />);
    expect(mockAdapter.requestAccess).not.toHaveBeenCalled();
    await act(async () => toggle().props.onValueChange(true));
    expect(mockRouter.push).toHaveBeenCalledWith('/steps/setup');
    expect(mockAdapter.requestAccess).not.toHaveBeenCalled();
  });

  it('switches straight back on once set up, asking only for steps and distance', async () => {
    mockPreferences = { ...mockPreferences, labs: { steps: { ...mockPreferences.labs.steps, setUp: true } } };
    await show(<LabsScreen />);
    await act(async () => toggle().props.onValueChange(true));
    expect(mockAdapter.requestAccess).toHaveBeenCalledWith(false);
    expect(mockPatch).toHaveBeenCalledWith({ on: true, startDate: today });
  });
});

describe('with Labs off', () => {
  const tab = () => screen.root.findAll((n) => typeof n.type !== 'string' && n.props.accessibilityLabel === 'Steps, set it up' && n.props.onPress);

  it('home offers it under the numbers and as a tab, without asking Health', async () => {
    await show(<HomeScreen />);
    expect(shown()).toContain('Scale today');
    expect(shown()).toContain('Walk it off, and see when.');
    expect(tab()).toHaveLength(1);
    expect(mockAdapter.requestAccess).not.toHaveBeenCalled();
    expect(mockAdapter.readDays).not.toHaveBeenCalled();
    await press('Try Steps');
    expect(mockRouter.push).toHaveBeenCalledWith('/steps/setup');
  });

  it('the Steps tab opens the setup', async () => {
    await show(<HomeScreen />);
    await press('Steps, set it up');
    expect(mockRouter.push).toHaveBeenCalledWith('/steps/setup');
  });

  it('home puts the offer away for good', async () => {
    await show(<HomeScreen />);
    await press('Not now');
    expect(mockPatch).toHaveBeenCalledWith({ inviteDismissed: true });
    await act(async () => screen.unmount());
    mockPreferences = { ...mockPreferences, labs: { steps: { ...mockPreferences.labs.steps, inviteDismissed: true } } };
    await show(<HomeScreen />);
    expect(shown()).not.toContain('Walk it off');
    expect(tab()).toHaveLength(0);
  });

  it('home has the tab but no card before the first weigh-in', async () => {
    mockWeighIns = [];
    await show(<HomeScreen />);
    expect(shown()).not.toContain('Walk it off');
    expect(tab()).toHaveLength(1);
  });

  it('home offers nothing without a health store, when gaining, or once set up and switched off', async () => {
    mockHasAdapter = false;
    await show(<HomeScreen />);
    expect(shown()).not.toMatch(/Walk it off|Steps/);
    await act(async () => screen.unmount());
    mockHasAdapter = true;
    const before = mockPreferences;
    mockPreferences = { ...before, goal: { ...before.goal, type: 'gain' } };
    await show(<HomeScreen />);
    expect(shown()).not.toMatch(/Walk it off|Steps/);
    await act(async () => screen.unmount());
    mockPreferences = { ...before, labs: { steps: { ...before.labs.steps, setUp: true } } };
    await show(<HomeScreen />);
    expect(shown()).not.toMatch(/Walk it off|Steps/);
  });

  it('Settings offers it, off, on iPhone', async () => {
    await show(<SettingsScreen />);
    expect(shown()).toMatch(/Labs Steps to goal Off/);
  });

  it('is hidden on Android and web', async () => {
    mockHasAdapter = false;
    await show(<SettingsScreen />);
    expect(shown()).not.toMatch(/Labs|Steps to goal/);
    await act(async () => screen.unmount());
    await show(<LabsScreen />);
    expect(shown()).toBe('redirect:/settings');
  });

  it('every Steps screen goes back home', async () => {
    for (const element of [<StepsScreen key="s" />, <MapScreen key="m" />, <ChoicesScreen key="c" />, <WeekScreen key="w" />, <WalkedScreen key="k" />, <AchievementsScreen key="a" />, <PlanetScreen key="l" />, <UnlockedScreen key="u" />]) {
      await show(element);
      expect(shown()).toBe('redirect:/');
      await act(async () => screen.unmount());
    }
  });
});

describe('with Labs on', () => {
  it('home has the tabs, and no offer', async () => {
    await show(<HomeScreen />, demo('number'));
    expect(shown()).toContain('Steps · 6,140');
    expect(shown()).not.toContain('Walk it off');
    await press('Steps, 6,140 today');
    expect(mockRouter.push).toHaveBeenCalledWith('/steps');
  });

  it('home has them before the first weigh-in too', async () => {
    mockWeighIns = [];
    await show(<HomeScreen />, demo('number'));
    expect(shown()).toContain('Steps · 6,140');
  });

  it('Steps goes back to the arrow with the tabs', async () => {
    await show(<StepsScreen />, demo('number'));
    await press('Arrow');
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });
});
