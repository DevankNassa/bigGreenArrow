import type { IsoDate } from '@/engine';
import type { ActivityDay } from '@/engine/steps';
import { addDays } from '@/lib/dates';

/** One value per local calendar day, for the days Health has something for. */
export type DailySums = ReadonlyMap<IsoDate, number>;

/** Every day from `from` to `to`, with whatever Health had for it. Days with nothing stay empty, not zero. */
export function toActivityDays(
  from: IsoDate,
  to: IsoDate,
  sums: { steps: DailySums; km: DailySums; kcal: DailySums },
): ActivityDay[] {
  const out: ActivityDay[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const steps = sums.steps.get(date);
    const km = sums.km.get(date);
    const kcal = sums.kcal.get(date);
    out.push({
      date,
      ...(steps !== undefined && { steps: Math.round(steps) }),
      ...(km !== undefined && { km }),
      ...(kcal !== undefined && { kcal: Math.round(kcal) }),
    });
  }
  return out;
}
