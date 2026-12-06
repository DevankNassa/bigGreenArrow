import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { AppState } from 'react-native';

import type { WeighIn } from '@/engine';
import type { ActivityDay } from '@/engine/steps';
import { addDays, localIsoDate } from '@/lib/dates';

import { DEFAULT_PREFERENCES, type Preferences, type StepsPreferences } from '../preferences';
import { StepsProvider, useSteps, type StepsData } from '../steps-context';

const mockAdapter = { requestAccess: jest.fn(), readDays: jest.fn(), openSettings: jest.fn() };
let mockHasAdapter = true;
jest.mock('@/health/activity', () => ({
  get activityAdapter() {
    return mockHasAdapter ? mockAdapter : null;
  },
}));
jest.mock('@/global.css', () => ({}));

let mockPreferences: Preferences;
let mockWeighIns: WeighIn[] = [];
let mockAvailable: boolean | null = true;
const mockPatch = jest.fn(async (patch: Partial<StepsPreferences>) => {
  const { labs } = mockPreferences;
  mockPreferences = { ...mockPreferences, labs: { ...labs, steps: { ...labs.steps, ...patch } } };
});
jest.mock('../data-context', () => ({
  useData: () => ({
    weighIns: mockWeighIns,
    preferences: mockPreferences,
    healthSync: { name: 'Apple Health', available: mockAvailable, syncing: false, error: null },
    patchSteps: mockPatch,
  }),
}));

const today = localIsoDate();
const days = (n: number, over: Partial<ActivityDay> = {}): ActivityDay[] =>
  Array.from({ length: n }, (_, i) => ({ date: addDays(today, i - n + 1), steps: 7000, km: 5, kcal: 2000, ...over }));

let seen: StepsData;
function Probe() {
  // eslint-disable-next-line react-hooks/globals -- the test reads what the screen would
  seen = useSteps();
  return null;
}

let screen: ReactTestRenderer;
async function mount(steps: Partial<StepsPreferences> = {}) {
  mockPreferences = {
    ...DEFAULT_PREFERENCES,
    goal: { ...DEFAULT_PREFERENCES.goal, targetKg: 78 },
    labs: { steps: { ...DEFAULT_PREFERENCES.labs.steps, ...steps } },
  };
  await act(async () => {
    screen = create(
      <StepsProvider>
        <Probe />
      </StepsProvider>,
    );
  });
}
const rerender = () =>
  act(async () => {
    screen.update(
      <StepsProvider>
        <Probe />
      </StepsProvider>,
    );
  });

let onAppState: ((s: string) => void) | undefined;
beforeEach(() => {
  jest.clearAllMocks();
  mockHasAdapter = true;
  mockAvailable = true;
  mockWeighIns = [];
  mockAdapter.requestAccess.mockResolvedValue(true);
  mockAdapter.readDays.mockResolvedValue(days(5));
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, fn) => {
    onAppState = fn as (s: string) => void;
    return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
  });
});
afterEach(() => act(async () => screen.unmount()));

describe('with Labs off', () => {
  it('never touches Health: no permission asked, nothing read, nothing stored', async () => {
    await mount();
    expect(AppState.addEventListener).not.toHaveBeenCalled();
    expect(seen).toMatchObject({ on: false, available: true, days: null, overview: null, series: [] });
    expect(mockAdapter.requestAccess).not.toHaveBeenCalled();
    expect(mockAdapter.readDays).not.toHaveBeenCalled();
    expect(mockPatch).not.toHaveBeenCalled();
  });

  it('isn\'t offered without a health store, and stays off there', async () => {
    mockHasAdapter = false; // Android and web
    await mount({ on: true });
    expect(seen).toMatchObject({ available: false, on: false });

    mockHasAdapter = true;
    mockAvailable = false; // iPad
    await rerender();
    expect(seen).toMatchObject({ available: false, on: false });
    expect(mockAdapter.readDays).not.toHaveBeenCalled();
  });
});

describe('turning it on', () => {
  it('asks Health then, and counts from that day', async () => {
    await mount();
    await act(() => seen.turnOn());
    expect(mockAdapter.requestAccess).toHaveBeenCalledTimes(1);
    expect(mockPatch).toHaveBeenCalledWith({ on: true, startDate: today });
    await rerender();
    expect(seen.on).toBe(true);
    expect(seen.overview!.totals.steps).toBe(7000);
  });

  it('keeps the first start date when turned on again', async () => {
    await mount({ startDate: '2026-01-05' });
    await act(() => seen.turnOn());
    expect(mockPatch).toHaveBeenCalledWith({ on: true, startDate: '2026-01-05' });
  });

  it('stays off when the prompt fails', async () => {
    mockAdapter.requestAccess.mockRejectedValue(new Error('Health is busy'));
    await mount();
    await act(() => seen.turnOn());
    expect(mockPatch).not.toHaveBeenCalled();
    expect(seen.error).toBe('Health is busy');
  });
});

describe('with Labs on', () => {
  it('reads again when the app comes back', async () => {
    await mount({ on: true, startDate: addDays(today, -2) });
    // Calories eaten are left alone until someone says an app logs their food.
    expect(mockAdapter.readDays).toHaveBeenCalledWith(addDays(today, -90), today, false);
    expect(seen.overview!.totals.steps).toBe(21_000);

    mockAdapter.readDays.mockResolvedValue(days(5, { steps: 8000 }));
    await act(async () => onAppState?.('active'));
    expect(seen.overview!.totals.steps).toBe(24_000);
  });

  it('reads back to an early start date, and reads food for someone who counts calories', async () => {
    await mount({ on: true, startDate: addDays(today, -400), countsCalories: true });
    expect(mockAdapter.readDays).toHaveBeenCalledWith(addDays(today, -400), today, true);
  });

  it('keeps the last steps and says what went wrong when a read fails', async () => {
    await mount({ on: true, startDate: today });
    mockAdapter.readDays.mockRejectedValue(new Error('locked'));
    await act(async () => onAppState?.('active'));
    expect(seen.error).toBe('locked');
    expect(seen.overview!.totals.today).toBe(7000);

    // Trying again asks for access first, which a new phone needs, and reads.
    mockAdapter.readDays.mockResolvedValue(days(5, { steps: 9000 }));
    await act(() => seen.refresh());
    expect(mockAdapter.requestAccess).toHaveBeenCalledTimes(1);
    expect(seen.error).toBeNull();
    expect(seen.overview!.totals.today).toBe(9000);
  });

  const profile = { heightCm: 180, birthYear: 1980, sex: 'male' as const };
  const weighIns = (n: number): WeighIn[] =>
    Array.from({ length: n }, (_, i) => ({
      id: `w${i}`,
      timestamp: `${addDays(today, i - n)}T07:00:00+00:00`,
      weightKg: 96 - i * 0.07,
      source: 'manual',
      excluded: false,
    }));

  it('keeps a new estimate for the week, once', async () => {
    mockWeighIns = weighIns(40);
    mockAdapter.readDays.mockResolvedValue(days(60));
    await mount({ on: true, startDate: addDays(today, -30), ...profile });
    expect(seen.overview!.forecast.status).toBe('ok');
    const stored = mockPatch.mock.calls.filter(([p]) => p.model);
    expect(stored).toHaveLength(1);
    expect(stored[0][0].model!.model.date).toBe(today);

    await rerender();
    await act(async () => onAppState?.('active'));
    expect(mockPatch.mock.calls.filter(([p]) => p.model)).toHaveLength(1);
  });

  it('keeps no estimate before there is one', async () => {
    mockWeighIns = weighIns(6);
    await mount({ on: true, startDate: today, ...profile });
    expect(seen.overview!.forecast).toMatchObject({ status: 'too_little' });
    expect(mockPatch).not.toHaveBeenCalled();
  });

  it('shows sample data without storing any of it', async () => {
    await mount();
    await act(async () =>
      seen.startDemo({
        prefs: { ...DEFAULT_PREFERENCES.labs.steps, on: true, startDate: addDays(today, -30), ...profile },
        days: days(60),
        weighIns: weighIns(40),
        goal: mockPreferences.goal,
        trend: mockPreferences.trend,
        unit: 'kg',
      }),
    );
    expect(seen).toMatchObject({ on: true, demo: true });
    expect(seen.overview!.forecast.status).toBe('ok');
    await act(() => seen.set({ view: 'plates' }));
    expect(seen.prefs.view).toBe('plates');
    expect(mockPatch).not.toHaveBeenCalled();
    expect(mockAdapter.readDays).not.toHaveBeenCalled();
    await act(async () => seen.startDemo(null));
    expect(seen.on).toBe(false);
  });
});
