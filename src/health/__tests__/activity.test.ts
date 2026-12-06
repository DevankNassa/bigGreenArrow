import { queryStatisticsCollectionForQuantity, requestAuthorization } from '@kingstinct/react-native-healthkit';

import { localIsoDate } from '@/lib/dates';

import { activityAdapter } from '../activity.ios';
import { toActivityDays } from '../activity-days';
import { healthAdapter } from '../adapter.ios';

jest.mock('@kingstinct/react-native-healthkit', () => ({
  requestAuthorization: jest.fn(async () => true),
  queryStatisticsCollectionForQuantity: jest.fn(),
  queryQuantitySamples: jest.fn(() => {
    throw new Error('raw samples would count the phone and the Watch twice');
  }),
}));

const query = queryStatisticsCollectionForQuantity as unknown as jest.Mock;
const STEPS = 'HKQuantityTypeIdentifierStepCount';
const DISTANCE = 'HKQuantityTypeIdentifierDistanceWalkingRunning';
const EATEN = 'HKQuantityTypeIdentifierDietaryEnergyConsumed';

const midnight = (y: number, m: number, d: number) => new Date(y, m - 1, d);
const day = (y: number, m: number, d: number, quantity?: number) => ({
  startDate: midnight(y, m, d),
  ...(quantity !== undefined && { sumQuantity: { quantity, unit: 'x' } }),
  sources: [],
});

beforeEach(() => {
  jest.clearAllMocks();
  query.mockImplementation(async (type: string) =>
    ({
      [STEPS]: [day(2026, 11, 29, 6140.2), day(2026, 11, 30)],
      [DISTANCE]: [day(2026, 11, 29, 4.4)],
      [EATEN]: [day(2026, 11, 30, 1990.6)],
    })[type],
  );
});

describe('reading activity from Apple Health', () => {
  it('asks to read steps and distance, calories eaten only from someone who counts them, and to write nothing', async () => {
    expect(await activityAdapter.requestAccess(false)).toBe(true);
    expect(requestAuthorization).toHaveBeenCalledTimes(1);
    expect(requestAuthorization).toHaveBeenLastCalledWith({ toRead: [STEPS, DISTANCE] });
    expect(await activityAdapter.requestAccess(true)).toBe(true);
    expect(requestAuthorization).toHaveBeenLastCalledWith({ toRead: [STEPS, DISTANCE, EATEN] });
  });

  it('leaves the weight prompt as it was', async () => {
    await healthAdapter.requestAccess();
    expect(requestAuthorization).toHaveBeenCalledWith({
      toRead: ['HKQuantityTypeIdentifierBodyMass'],
      toShare: ['HKQuantityTypeIdentifierBodyMass'],
    });
  });

  it('uses daily totals from local midnight, one day at a time', async () => {
    await activityAdapter.readDays('2026-11-28', '2026-12-01', true);
    expect(query).toHaveBeenCalledTimes(3);
    for (const [type, options, anchor, interval, { unit, filter }] of query.mock.calls) {
      expect(options).toEqual(['cumulativeSum']);
      expect(localIsoDate(anchor)).toBe('2026-11-28');
      expect([anchor.getHours(), anchor.getMinutes()]).toEqual([0, 0]);
      expect(interval).toEqual({ day: 1 });
      expect(filter.date.startDate).toEqual(anchor);
      expect(unit).toBe({ [STEPS]: 'count', [DISTANCE]: 'km', [EATEN]: 'kcal' }[type as string]);
    }
  });

  it('returns every day, leaving out what Health has nothing for', async () => {
    expect(await activityAdapter.readDays('2026-11-28', '2026-12-01', true)).toEqual([
      { date: '2026-11-28' },
      { date: '2026-11-29', steps: 6140, km: 4.4 },
      { date: '2026-11-30', kcal: 1991 },
      { date: '2026-12-01' },
    ]);
  });

  it('leaves food alone when calories are switched off', async () => {
    const days = await activityAdapter.readDays('2026-11-28', '2026-12-01', false);
    expect(query.mock.calls.map(([type]) => type)).toEqual([STEPS, DISTANCE]);
    expect(days.some((d) => d.kcal !== undefined)).toBe(false);
  });

  it('passes a failed read on', async () => {
    query.mockRejectedValue(new Error('Protected health data is inaccessible'));
    await expect(activityAdapter.readDays('2026-11-28', '2026-12-01', true)).rejects.toThrow('inaccessible');
  });
});

describe('toActivityDays', () => {
  it('ignores days outside the range and copes with the clocks changing', () => {
    const steps = new Map([
      ['2026-10-24', 1],
      ['2026-10-25', 2],
      ['2026-10-26', 3],
    ]);
    expect(toActivityDays('2026-10-25', '2026-10-26', { steps, km: new Map(), kcal: new Map() })).toEqual([
      { date: '2026-10-25', steps: 2 },
      { date: '2026-10-26', steps: 3 },
    ]);
  });

  it('is empty when the range is', () => {
    expect(toActivityDays('2026-10-26', '2026-10-25', { steps: new Map(), km: new Map(), kcal: new Map() })).toEqual([]);
  });
});
