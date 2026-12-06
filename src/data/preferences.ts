import {
  DEFAULT_FLAT_BAND_PCT,
  DEFAULT_TARGET_BAND_PCT,
  DEFAULT_TREND_SETTINGS,
  type Goal,
  type TrendSettings,
  type IsoDate,
  type WeightUnit,
} from '@/engine';
import type { StepsSettings, StoredModel } from '@/engine/steps';

import type { Db } from './db';

/** Apple Health / Health Connect sync (SPEC §8). */
export interface HealthPreferences {
  /** Read weight from Health. Turned on by connecting, off by the user or when permission goes away. */
  read: boolean;
  /** Also save manual weigh-ins to Health. */
  writeBack: boolean;
  /** HealthKit anchor or Health Connect changes token; unset means the next sync reads everything. */
  syncToken?: string;
  /** ISO timestamp of the last successful sync. */
  lastSyncAt?: string;
}

/** "Steps to goal" (SPEC §18). */
export interface StepsPreferences extends Omit<StepsSettings, 'startDate'> {
  on: boolean;
  /** Set the first time it's turned on; steps count from here. */
  startDate?: IsoDate;
  /** The Steps screen as one big number, or a plate per kilo. */
  view: 'number' | 'plates';
  /** Ids of the achievements whose unlock moment has been shown. */
  celebrated: string[];
  /** The learned estimate, kept for a week at a time. */
  model?: StoredModel;
  /** Chosen under "Why it moved": some more steps a day for a while. Never changes the food plan. */
  walkIn?: { from: IsoDate; days: number };
  /** The setup (intro, about you, calories, Health, daily steps) has been finished once. */
  setUp?: boolean;
  /** "Not now" on the Home invite: it never shows again. */
  inviteDismissed?: boolean;
}

/** Settings → Labs: optional, off until the user turns one on. */
export interface LabsPreferences {
  steps: StepsPreferences;
}

export interface Preferences {
  /** False until onboarding is finished; the home screen redirects there. */
  onboarded: boolean;
  unit: WeightUnit;
  goal: Goal;
  trend: TrendSettings;
  /** iOS: show the arrow on the app icon. Off by default, since iOS pops up an alert on every change. */
  liveAppIcon: boolean;
  /** Leave the day's scale reading off the home screen; the trend still shows. */
  hideScaleWeight: boolean;
  health: HealthPreferences;
  labs: LabsPreferences;
}

/** Starting values; onboarding has the user choose their own goal and pace (SPEC §7.6). */
export const DEFAULT_PREFERENCES: Preferences = {
  onboarded: false,
  unit: 'kg',
  goal: {
    type: 'lose',
    optimalMinPct: 0.5,
    optimalMaxPct: 1.0,
    flatBandPct: DEFAULT_FLAT_BAND_PCT,
    targetBandPct: DEFAULT_TARGET_BAND_PCT,
  },
  trend: DEFAULT_TREND_SETTINGS,
  liveAppIcon: false,
  hideScaleWeight: false,
  health: { read: false, writeBack: true },
  labs: { steps: { on: false, view: 'number', celebrated: [] } },
};

type Key = keyof Preferences;

/** Objects that stand or fall as a whole: a stored one replaces the default instead of mixing with it. */
const WHOLE = new Set(['smoothing']);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** `stored` over `defaults`, key by key at every level, so a setting added later keeps its default. */
function withDefaults(defaults: unknown, stored: unknown): unknown {
  if (!isObject(defaults)) return stored;
  // A value that should be an object but isn't can't be used.
  if (!isObject(stored)) return defaults;
  const merged: Record<string, unknown> = { ...defaults };
  for (const [key, value] of Object.entries(stored)) {
    merged[key] = key in defaults && !WHOLE.has(key) ? withDefaults(defaults[key], value) : value;
  }
  return merged;
}

/** Stored preferences over the defaults, nested ones included. Each top-level key is a JSON value in its own row. */
export async function getPreferences(db: Db): Promise<Preferences> {
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM preferences',
    [],
  );
  const prefs: Record<string, unknown> = { ...DEFAULT_PREFERENCES };
  for (const { key, value } of rows) {
    if (key in prefs) prefs[key] = withDefaults(prefs[key], JSON.parse(value));
  }
  return prefs as unknown as Preferences;
}

export async function setPreference<K extends Key>(db: Db, key: K, value: Preferences[K]): Promise<void> {
  await db.runAsync(
    'INSERT INTO preferences (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
    [key, JSON.stringify(value)],
  );
}

let patches: Promise<unknown> = Promise.resolve();

/**
 * Changes some of the steps settings, leaving the others as they are in the
 * database. One at a time, so two changes at once can't undo each other.
 */
export function patchSteps(db: Db, patch: Partial<StepsPreferences>): Promise<void> {
  const job = async () => {
    const { labs } = await getPreferences(db);
    await setPreference(db, 'labs', { ...labs, steps: { ...labs.steps, ...patch } });
  };
  const run = patches.then(job, job);
  patches = run.catch(() => undefined);
  return run;
}
