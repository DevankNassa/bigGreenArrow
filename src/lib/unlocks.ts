import { achievementStates, uncelebrated, type AchievementState, type StepTotals } from '@/engine/steps';

/**
 * Unlock moments already shown since the app started. The stored list is the
 * real record; this covers the moment between showing one and storing it.
 */
const shown = new Set<string>();

/** Earned achievements whose moment hasn't been shown. Sample data can always be replayed. */
export function pendingUnlocks(
  totals: StepTotals,
  country: string | undefined,
  celebrated: readonly string[],
  demo: boolean,
): AchievementState[] {
  const pending = uncelebrated(achievementStates(totals, country, celebrated), celebrated);
  return demo ? pending : pending.filter((s) => !shown.has(s.achievement.id));
}

export function markShown(id: string): void {
  shown.add(id);
}
