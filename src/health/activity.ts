import type { ActivityAdapter } from './types';

/** Steps are read on iPhone only for now (SPEC §18). iOS picks up activity.ios.ts. */
export const activityAdapter: ActivityAdapter | null = null;
