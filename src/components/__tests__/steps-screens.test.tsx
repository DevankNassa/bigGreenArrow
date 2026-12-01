import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { ReactElement } from 'react';

import HomeScreen from '@/app/index';
import SettingsScreen from '@/app/settings/index';
import LabsScreen from '@/app/settings/labs';
import AchievementsScreen from '@/app/steps/achievements';
import StepsScreen from '@/app/steps/index';
import MapScreen from '@/app/steps/map';
import PathScreen from '@/app/steps/path';
import PlanetScreen from '@/app/steps/planet';
import ReachScreen from '@/app/steps/reach';
import UnlockedScreen from '@/app/steps/unlocked';
import WhyScreen from '@/app/steps/why';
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
  '/steps/path': <PathScreen />,
  '/steps/why': <WhyScreen />,
  '/steps/reach': <ReachScreen />,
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
  it('shows totals, a range and what it assumes', async () => {
    await show(<StepsScreen />, demo('number'));
    expect(shown()).toMatch(/Left to goal/);
    expect(shown()).toMatch(/\d–\d.* million/);
    expect(shown()).toMatch(/\d+–\d+ months/);
    expect(shown()).toContain('your plan of 2,000 calories and 7,000 steps a day');
  });

  it('switches to plates and remembers it', async () => {
    await show(<StepsScreen />, demo('number'));
    await press('Plates');
    expect(shown()).toContain('Kilos walked off');
    expect(steps.prefs.view).toBe('plates');
    await press('Number');
    expect(steps.prefs.view).toBe('number');
  });

  it('gives no estimate with too little data', async () => {
    await show(<StepsScreen />, demo('too-little'));
    expect(shown()).toContain('Learning how you burn');
    expect(shown()).toContain('Four more weigh-ins');
    expect(shown()).not.toContain('Left to goal');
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
    expect(shown()).not.toMatch(/Left to goal|Plates|months/);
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
  const label = () =>
    screen.root.find((n) => typeof n.type === 'string' && /^Map of calories/.test(n.props.accessibilityLabel ?? '')).props
      .accessibilityLabel as string;
  const map = () => screen.root.find((n) => typeof n.type === 'string' && /^Map of calories/.test(n.props.accessibilityLabel ?? ''));
  const touch = (x: number, y: number) => ({ nativeEvent: { pageX: x, pageY: y, locationX: x, locationY: y } });

  it('moves the plan by dragging, never below the floor', async () => {
    await show(<MapScreen />, demo('map'));
    expect(label()).toContain('2,000 calories, 7,000 steps');
    await act(async () => map().props.onResponderGrant(touch(200, 150)));
    expect(label()).not.toContain('2,000 calories, 7,000 steps');
    await act(async () => map().props.onResponderMove(touch(-500, 150)));
    await act(async () => map().props.onResponderRelease());
    const forecast = steps.overview!.forecast;
    if (forecast.status !== 'ok') throw new Error(forecast.status);
    expect(label()).toContain(`${forecast.floorKcal.toLocaleString('en-US')} calories`);
    // Nothing is stored until asked.
    expect(steps.prefs.caloriePlan).toBe(2000);
    await press('Make this my plan');
    expect(steps.prefs.caloriePlan).toBe(forecast.floorKcal);
  });

  it('can be moved without dragging', async () => {
    await show(<MapScreen />, demo('map'));
    const stepper = screen.root.find((n) => typeof n.type === 'string' && n.props.accessibilityLabel === 'Calories a day');
    await act(async () => stepper.props.onAccessibilityAction({ nativeEvent: { actionName: 'decrement' } }));
    expect(label()).toContain('1,950 calories');
    await press('My plan');
    expect(label()).toContain('2,000 calories');
  });

  it('says what the line and the puck are', async () => {
    await show(<MapScreen />, demo('map'));
    expect(shown()).toContain('your weeks');
    expect(shown()).toContain('your plan');
  });
});

describe('out of reach', () => {
  it('says where it levels off and what would reach it', async () => {
    await show(<ReachScreen />, demo('reach'));
    expect(shown()).toMatch(/LEVELS OFF/);
    expect(shown()).toMatch(/Eat .* less a day/);
    expect(shown()).toContain('Talk to a doctor before going lower.');
  });
});

describe('Labs settings', () => {
  const type = (text: string) =>
    act(async () => screen.root.find((n) => typeof n.type !== 'string' && n.props.onChangeText && n.props.onSubmitEditing).props.onChangeText(text));

  it('refuses a plan below the floor', async () => {
    await show(<LabsScreen />, demo('labs'));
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

  it('asks Health only when switched on', async () => {
    await show(<LabsScreen />);
    expect(shown()).not.toContain('Calorie plan');
    expect(mockAdapter.requestAccess).not.toHaveBeenCalled();
    const toggle = screen.root.find((n) => typeof n.type !== 'string' && n.props.accessibilityLabel === 'Steps to goal' && n.props.onValueChange);
    await act(async () => toggle.props.onValueChange(true));
    expect(mockAdapter.requestAccess).toHaveBeenCalledTimes(1);
    expect(mockPatch).toHaveBeenCalledWith({ on: true, startDate: today });
  });
});

describe('with Labs off', () => {
  it('home has no new row and Health is left alone', async () => {
    await show(<HomeScreen />);
    expect(shown()).toContain('Scale today');
    expect(shown()).not.toContain('Steps today');
    expect(mockAdapter.requestAccess).not.toHaveBeenCalled();
    expect(mockAdapter.readDays).not.toHaveBeenCalled();
  });

  it('home is the same with or without a health store', async () => {
    await show(<HomeScreen />);
    const withStore = drawn();
    await act(async () => screen.unmount());
    mockHasAdapter = false;
    await show(<HomeScreen />);
    expect(drawn()).toBe(withStore);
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
    for (const element of [<StepsScreen key="s" />, <MapScreen key="m" />, <PathScreen key="p" />, <WhyScreen key="w" />, <ReachScreen key="r" />, <AchievementsScreen key="a" />, <PlanetScreen key="l" />, <UnlockedScreen key="u" />]) {
      await show(element);
      expect(shown()).toBe('redirect:/');
      await act(async () => screen.unmount());
    }
  });
});

describe('with Labs on', () => {
  it('home has the row, and only with it', async () => {
    await show(<HomeScreen />, demo('number'));
    expect(shown()).toContain('Steps today');
    expect(shown()).toContain('6,140 ›');
    await press('Steps today, 6,140');
    expect(mockRouter.push).toHaveBeenCalledWith('/steps');
  });

  it('home has it before the first weigh-in too', async () => {
    mockWeighIns = [];
    await show(<HomeScreen />, demo('number'));
    expect(shown()).toContain('Steps today');
  });
});
