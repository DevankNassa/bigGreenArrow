import type { WeighIn } from '@/engine';

import { deleteAllData, migrate, type Db } from '../db';
import { DEFAULT_PREFERENCES, getPreferences, patchSteps, setPreference } from '../preferences';
import {
  deleteWeighIn,
  insertWeighIn,
  listWeighIns,
  newManualWeighIn,
  updateWeighIn,
} from '../weigh-ins';
import { openTestDb } from '../__fixtures__/test-db';

jest.mock('expo-crypto', () => {
  let n = 0;
  return { randomUUID: () => `uuid-${++n}` };
});

let db: Db;
beforeEach(async () => {
  db = openTestDb();
  await migrate(db);
});

const manual = (timestamp: string, weightKg: number, note?: string) =>
  newManualWeighIn({ timestamp, weightKg, note });

describe('migrate', () => {
  it('sets the schema version and is safe to run again', async () => {
    await migrate(db);
    const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    expect(row?.user_version).toBe(1);
  });
});

describe('weigh-ins', () => {
  it('round-trips every field', async () => {
    const full: WeighIn = {
      id: 'hk-1',
      timestamp: '2026-10-21T07:00:00+02:00',
      weightKg: 82.4,
      source: 'apple_health',
      externalId: 'ABC-123',
      originApp: 'Withings',
      note: 'after travel',
      excluded: true,
    };
    await insertWeighIn(db, full);
    expect(await listWeighIns(db)).toEqual([full]);
  });

  it('omits optional fields that are not set', async () => {
    await insertWeighIn(db, manual('2026-10-21T07:00:00+02:00', 82.4));
    const [w] = await listWeighIns(db);
    expect(Object.keys(w).sort()).toEqual(['excluded', 'id', 'source', 'timestamp', 'weightKg']);
  });

  it('lists oldest first', async () => {
    await insertWeighIn(db, manual('2026-10-21T07:00:00+02:00', 82));
    await insertWeighIn(db, manual('2026-10-19T07:00:00+02:00', 83));
    expect((await listWeighIns(db)).map((w) => w.weightKg)).toEqual([83, 82]);
  });

  it('updates and deletes', async () => {
    const w = manual('2026-10-21T07:00:00+02:00', 82.4);
    await insertWeighIn(db, w);
    await updateWeighIn(db, { ...w, weightKg: 82.1, note: 'fixed typo', excluded: true });
    expect(await listWeighIns(db)).toEqual([{ ...w, weightKg: 82.1, note: 'fixed typo', excluded: true }]);

    await deleteWeighIn(db, w.id);
    expect(await listWeighIns(db)).toEqual([]);
  });

  it('refuses the same Health sample twice', async () => {
    const sample: WeighIn = {
      id: 'a',
      timestamp: '2026-10-21T07:00:00+02:00',
      weightKg: 82.4,
      source: 'health_connect',
      externalId: 'hc-1',
      excluded: false,
    };
    await insertWeighIn(db, sample);
    await expect(insertWeighIn(db, { ...sample, id: 'b' })).rejects.toThrow();
  });

  it('trims notes and drops blank ones', () => {
    expect(manual('2026-10-21T07:00:00+02:00', 82, '  ate late  ').note).toBe('ate late');
    expect(manual('2026-10-21T07:00:00+02:00', 82, '   ')).not.toHaveProperty('note');
  });
});

describe('deleteAllData', () => {
  it('removes weigh-ins and preferences', async () => {
    await insertWeighIn(db, manual('2026-10-21T07:00:00+02:00', 82.4));
    await setPreference(db, 'onboarded', true);
    await deleteAllData(db);
    expect(await listWeighIns(db)).toEqual([]);
    expect(await getPreferences(db)).toEqual(DEFAULT_PREFERENCES);
  });
});

describe('preferences', () => {
  it('falls back to defaults', async () => {
    expect(await getPreferences(db)).toEqual(DEFAULT_PREFERENCES);
  });

  it('stores and overwrites individual keys', async () => {
    await setPreference(db, 'unit', 'lb');
    await setPreference(db, 'unit', 'kg');
    const goal = { ...DEFAULT_PREFERENCES.goal, type: 'gain' as const, targetKg: 75 };
    await setPreference(db, 'goal', goal);

    const prefs = await getPreferences(db);
    expect(prefs.unit).toBe('kg');
    expect(prefs.goal).toEqual(goal);
    expect(prefs.trend).toEqual(DEFAULT_PREFERENCES.trend);
  });
});

describe('nested preference defaults', () => {
  const store = (key: string, value: unknown) =>
    db.runAsync('INSERT INTO preferences (key, value) VALUES (?, ?)', [key, JSON.stringify(value)]);

  it('keeps the defaults of settings added after something was stored', async () => {
    await store('health', { read: true });
    await store('labs', { steps: { on: true, heightCm: 180 } });
    const prefs = await getPreferences(db);
    expect(prefs.health).toEqual({ read: true, writeBack: true });
    expect(prefs.labs.steps).toEqual({ on: true, heightCm: 180, view: 'number', celebrated: [], readCalories: true });
  });

  it('has Labs off by default, also for someone who stored other preferences', async () => {
    await store('unit', 'lb');
    expect((await getPreferences(db)).labs.steps.on).toBe(false);
  });

  it('replaces lists and whole choices instead of mixing them', async () => {
    await store('trend', { smoothing: { method: 'sma', windowDays: 7 }, sameDayRule: 'last' });
    await store('labs', { steps: { celebrated: ['total-10000'] } });
    const prefs = await getPreferences(db);
    expect(prefs.trend).toEqual({
      smoothing: { method: 'sma', windowDays: 7 },
      sameDayRule: 'last',
      slopeLookbackDays: DEFAULT_PREFERENCES.trend.slopeLookbackDays,
    });
    expect(prefs.labs.steps.celebrated).toEqual(['total-10000']);
  });

  it('keeps optional values, and false, and ignores what it cannot use', async () => {
    await store('goal', { ...DEFAULT_PREFERENCES.goal, targetKg: 78 });
    await store('labs', null);
    await store('liveAppIcon', false);
    await store('somethingElse', 1);
    const prefs = await getPreferences(db);
    expect(prefs.goal.targetKg).toBe(78);
    expect(prefs.labs).toEqual(DEFAULT_PREFERENCES.labs);
    expect(prefs).not.toHaveProperty('somethingElse');
  });

  it('never changes the defaults themselves', async () => {
    await store('labs', { steps: { on: true } });
    await getPreferences(db);
    expect(DEFAULT_PREFERENCES.labs.steps.on).toBe(false);
  });
});

describe('patchSteps', () => {
  it('changes only what it is given, even when two run at once', async () => {
    await Promise.all([
      patchSteps(db, { on: true, startDate: '2026-12-01' }),
      patchSteps(db, { celebrated: ['total-10000'] }),
      patchSteps(db, { caloriePlan: 2000 }),
    ]);
    expect((await getPreferences(db)).labs.steps).toMatchObject({
      on: true,
      startDate: '2026-12-01',
      celebrated: ['total-10000'],
      caloriePlan: 2000,
      view: 'number',
    });
  });

  it('can clear an optional setting', async () => {
    await patchSteps(db, { heightCm: 180 });
    await patchSteps(db, { heightCm: undefined });
    expect((await getPreferences(db)).labs.steps).not.toHaveProperty('heightCm');
  });
});
