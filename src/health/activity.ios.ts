import { queryStatisticsCollectionForQuantity, requestAuthorization } from '@kingstinct/react-native-healthkit';

import type { IsoDate } from '@/engine';
import { localIsoDate } from '@/lib/dates';

import { toActivityDays, type DailySums } from './activity-days';
import { healthAdapter } from './adapter.ios';
import type { ActivityAdapter } from './types';

const STEPS = 'HKQuantityTypeIdentifierStepCount';
const DISTANCE = 'HKQuantityTypeIdentifierDistanceWalkingRunning';
const EATEN = 'HKQuantityTypeIdentifierDietaryEnergyConsumed';

const UNITS = { [STEPS]: 'count', [DISTANCE]: 'km', [EATEN]: 'kcal' } as const;

/**
 * Health's own daily totals, which count what the phone and the Watch both saw
 * only once. Adding up raw samples would count it twice. Days run from local
 * midnight, and Health keeps them right when the clocks change.
 */
async function dailySums(type: keyof typeof UNITS, from: IsoDate): Promise<DailySums> {
  const [y, m, d] = from.split('-').map(Number);
  const midnight = new Date(y, m - 1, d);
  const days = await queryStatisticsCollectionForQuantity(type, ['cumulativeSum'], midnight, { day: 1 }, {
    unit: UNITS[type],
    filter: { date: { startDate: midnight, endDate: new Date() } },
  });
  const sums = new Map<IsoDate, number>();
  for (const day of days) {
    if (day.startDate && day.sumQuantity) sums.set(localIsoDate(day.startDate), day.sumQuantity.quantity);
  }
  return sums;
}

/**
 * Apple Health's steps, walking distance and calories eaten. Like weight, a
 * denied read looks the same as no data.
 */
export const activityAdapter: ActivityAdapter = {
  requestAccess: (calories) => requestAuthorization({ toRead: calories ? [STEPS, DISTANCE, EATEN] : [STEPS, DISTANCE] }),

  async readDays(from, to, calories) {
    const [steps, km, kcal] = await Promise.all([
      dailySums(STEPS, from),
      dailySums(DISTANCE, from),
      calories ? dailySums(EATEN, from) : new Map<IsoDate, number>(),
    ]);
    return toActivityDays(from, to, { steps, km, kcal });
  },

  openSettings: healthAdapter.openSettings,
};
