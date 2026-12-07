import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { analyze, dayNumber, type Goal, type IsoDate, type TrendPoint, type TrendSettings, type WeighIn, type WeightUnit } from '@/engine';
import { stepsOverview, type ActivityDay, type StepsOverview } from '@/engine/steps';
import { activityAdapter } from '@/health/activity';
import { ForcedScheme } from '@/hooks/use-theme';
import { addDays, localIsoDate } from '@/lib/dates';

import { useData } from './data-context';
import type { StepsPreferences } from './preferences';

/** Enough history for the learning window, and the weeks before the trail that infer its calories. */
const READ_BACK_DAYS = 90;

/** Sample data shown instead of the person's own, from the development-only demo screen. Nothing of it is stored. */
export interface StepsDemo {
  prefs: StepsPreferences;
  days: ActivityDay[];
  weighIns: WeighIn[];
  goal: Goal;
  trend: TrendSettings;
  unit: WeightUnit;
  scheme?: 'light' | 'dark';
}

export interface StepsData {
  /** Labs can be offered here: an iPhone with Apple Health, or sample data. */
  available: boolean;
  /** "Steps to goal" is switched on. */
  on: boolean;
  /** Off, never set up and not put away, with a weight-loss goal: Home offers it, with a Steps tab that opens the setup. */
  offered: boolean;
  prefs: StepsPreferences;
  today: IsoDate;
  goal: Goal;
  unit: WeightUnit;
  series: TrendPoint[];
  /** Null until Health has answered. */
  days: ActivityDay[] | null;
  /** Null until then too. */
  overview: StepsOverview | null;
  loading: boolean;
  error: string | null;
  /** Asks Health for access and switches the option on. Calories eaten are asked for only from someone who counts them. */
  turnOn: (calories?: boolean) => Promise<void>;
  turnOff: () => Promise<void>;
  set: (patch: Partial<StepsPreferences>) => Promise<void>;
  /** Tries again after a failed read: asks Health again (for calories too when `calories`, which defaults to the stored choice) and reads again. */
  refresh: (calories?: boolean) => Promise<void>;
  openHealthSettings: () => void;
  startDemo: (demo: StepsDemo | null) => void;
  demo: boolean;
}

const StepsContext = createContext<StepsData | null>(null);

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** What one read of Health returned, and whether it asked for calories. */
interface Read {
  calories: boolean;
  days: ActivityDay[];
}

/**
 * Daily steps, distance and food for the "Steps to goal" Labs option (SPEC
 * §18), read again whenever the app comes to the foreground. While the option
 * is off it never touches Health.
 */
export function StepsProvider({ children }: { children: ReactNode }) {
  const { weighIns, preferences, healthSync, patchSteps } = useData();
  const [demo, setDemo] = useState<StepsDemo | null>(null);
  const [today, setToday] = useState(() => localIsoDate());
  const [read, setRead] = useState<Read | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reads, setReads] = useState(0);

  const stored = preferences.labs.steps;
  const supported = activityAdapter !== null && healthSync.available !== false;
  const readingHealth = supported && stored.on && demo === null;
  const startDate = stored.startDate ?? today;
  const oldest = addDays(today, -READ_BACK_DAYS);
  const from = startDate < oldest ? startDate : oldest;
  // Calories eaten are read only from someone who said an app logs their food.
  const readCalories = stored.countsCalories === true;

  useEffect(() => {
    if (!readingHealth) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setToday(localIsoDate());
      setReads((n) => n + 1);
    });
    return () => sub.remove();
  }, [readingHealth]);

  useEffect(() => {
    const adapter = activityAdapter;
    if (!readingHealth || !adapter) return;
    let cancelled = false;
    // Set from a promise callback, like the answer itself, so the effect never sets state as it runs.
    Promise.resolve()
      .then(() => {
        if (!cancelled) setLoading(true);
        return adapter.readDays(from, today, readCalories);
      })
      .then(
        (days) => {
          if (cancelled) return;
          setRead({ calories: readCalories, days });
          setError(null);
          setLoading(false);
        },
        (e) => {
          if (cancelled) return;
          setError(errorText(e));
          setLoading(false);
        },
      );
    return () => {
      cancelled = true;
    };
  }, [from, readCalories, readingHealth, reads, today]);

  const prefs = demo?.prefs ?? stored;
  const on = demo !== null || (supported && stored.on);
  const goal = demo?.goal ?? preferences.goal;
  const unit = demo?.unit ?? preferences.unit;
  // Off, the provider does no work at all.
  const series = on ? analyze(demo?.weighIns ?? weighIns, goal, demo?.trend ?? preferences.trend, today).series : [];
  // A read from before the option was switched off, or while calories were on, must not linger.
  const health = readingHealth && read ? (readCalories ? read.days : withoutFood(read.days)) : null;
  const days = demo?.days ?? health;
  const overview =
    on && days
      ? stepsOverview({
          today,
          goal,
          series,
          days,
          settings: { ...prefs, startDate: prefs.startDate ?? today },
          stored: prefs.model,
        })
      : null;

  // Keep a newly learned estimate for the coming week, unless it's from a read that calories were left out of.
  const complete = read !== null && (read.calories || !readCalories);
  const toStore = demo === null && complete && overview ? overview.toStore : null;
  const storeKey = toStore && `${toStore.key} ${dayNumber(toStore.model.date)}`;
  useEffect(() => {
    if (!toStore) return;
    patchSteps({ model: toStore }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per learned model, not per render
  }, [storeKey]);

  const data: StepsData = {
    available: supported || demo !== null,
    on,
    offered: supported && !on && goal.type === 'lose' && !prefs.setUp && !prefs.inviteDismissed,
    prefs,
    today,
    goal,
    unit,
    series,
    days,
    overview,
    loading,
    error,
    async turnOn(calories = readCalories) {
      if (!activityAdapter) return;
      setError(null);
      try {
        if (!(await activityAdapter.requestAccess(calories))) return;
        const now = localIsoDate();
        setToday(now);
        await patchSteps({ on: true, startDate: stored.startDate ?? now });
      } catch (e) {
        setError(errorText(e));
      }
    },
    turnOff: () => patchSteps({ on: false }),
    async set(patch) {
      if (demo) setDemo((d) => d && { ...d, prefs: { ...d.prefs, ...patch } });
      else await patchSteps(patch);
    },
    async refresh(calories = readCalories) {
      // Asking again shows nothing unless Health never asked, e.g. after moving to a new phone.
      await activityAdapter?.requestAccess(calories).catch(() => undefined);
      setReads((n) => n + 1);
    },
    openHealthSettings: () => activityAdapter?.openSettings(),
    startDemo: setDemo,
    demo: demo !== null,
  };

  return (
    <StepsContext value={data}>
      <ForcedScheme value={demo?.scheme ?? null}>{children}</ForcedScheme>
    </StepsContext>
  );
}

function withoutFood(days: ActivityDay[]): ActivityDay[] {
  return days.map(({ kcal: _kcal, ...d }) => d);
}

export function useSteps(): StepsData {
  const data = use(StepsContext);
  if (!data) throw new Error('useSteps must be used inside <StepsProvider>');
  return data;
}
