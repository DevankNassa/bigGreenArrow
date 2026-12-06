import { fromKg, type IsoDate, type WeightUnit } from '@/engine';
import {
  COUNTRIES,
  DAYS_PER_MONTH,
  KCAL_PER_KG,
  isCountry,
  type Achievement,
  type AchievementState,
  type PlanetId,
  type Range,
} from '@/engine/steps';

/** 206400 → "206,400". */
export function grouped(n: number): string {
  const digits = String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+$)/g, ',');
  return n <= -0.5 ? `−${digits}` : digits;
}

const round = (n: number, to: number) => Math.round(n / to) * to;

/** "2.7 million", or "640,000" under a million. */
export function aboutSteps(n: number): string {
  return n >= 995_000 ? `${(n / 1e6).toFixed(1)} million` : grouped(round(n, n >= 10_000 ? 10_000 : 1000));
}

/** "2.3–2.7 million". An open end reads "from 2.3 million". */
export function stepsLeft({ lo, hi }: Range): string {
  if (hi === Infinity) return `from ${aboutSteps(lo)}`;
  const [a, b] = [aboutSteps(lo), aboutSteps(hi)];
  if (a === b) return `about ${a}`;
  return a.endsWith(' million') && b.endsWith(' million') ? `${a.replace(' million', '')}–${b}` : `${a}–${b}`;
}

/** "11–13 months", "5–7 weeks" when it's near, years when it's far. Always a range. */
export function timeLeft({ lo, mid, hi }: Range): string {
  const [unit, size] =
    mid < 60 ? ['weeks', 7] : mid < 48 * DAYS_PER_MONTH ? ['months', DAYS_PER_MONTH] : ['years', 12 * DAYS_PER_MONTH];
  const n = (days: number) => Math.round(days / size);
  if (hi === Infinity) return `from ${Math.max(1, n(lo))} ${Math.max(1, n(lo)) === 1 ? unit.slice(0, -1) : unit}`;
  if (n(lo) !== n(hi)) return `${n(lo)}–${n(hi)} ${unit}`;
  // Never one number on its own, as if it were exact.
  const from = Math.floor(lo / size);
  return `${from}–${Math.max(Math.ceil(hi / size), from + 1)} ${unit}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2027-11-18" → "Nov 2027". */
export function monthYear(date: IsoDate): string {
  return `${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;
}

/** "2 Dec 2026". */
export function shortDate(date: IsoDate): string {
  return `${Number(date.slice(8))} ${monthYear(date)}`;
}

/** Day counts for how far the finish moved: under ten to one decimal, "4 days". */
export function dayCount(days: number): string {
  const n = Math.abs(days);
  const text = n >= 10 ? grouped(n) : n.toFixed(1).replace(/\.0$/, '');
  return `${text} ${text === '1' ? 'day' : 'days'}`;
}

/** "4 days later", "1.5 days sooner", or "No change". */
export function shiftText(days: number): string {
  if (Math.abs(days) < 0.05) return 'No change';
  return `${dayCount(days)} ${days > 0 ? 'later' : 'sooner'}`;
}

/** A week's change to the finish, in whole days: "2 days sooner", "1 day later", or "On track" under half a day. */
export function weekShift(days: number): string {
  const n = Math.round(Math.abs(days));
  if (n === 0) return 'On track';
  return `${grouped(n)} ${n === 1 ? 'day' : 'days'} ${days > 0 ? 'later' : 'sooner'}`;
}

/** "+31,000", "−3,500", "0". */
export function signedSteps(n: number): string {
  const r = Math.round(n);
  if (r === 0) return '0';
  return `${r > 0 ? '+' : '−'}${grouped(Math.abs(r))}`;
}

/**
 * Rounds steps that are shown with their sum to one size, coarse enough not to
 * look exact and fine enough to keep the smallest, so the sum still adds up.
 */
export function roundTogether(values: readonly number[]): number[] {
  const sizes = values.map(Math.abs).filter((n) => n >= 5);
  const [least, most] = [Math.min(...sizes), Math.max(...sizes)];
  const size = most >= 10_000 && least >= 2500 ? 500 : most >= 1000 ? 100 : 10;
  return values.map((n) => round(n, size) || 0);
}

/** A weight in whole units, for "levels off near 86 kg". */
export function aboutWeight(kg: number, unit: WeightUnit): string {
  return `${Math.round(fromKg(kg, unit))} ${unit}`;
}

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen'];

/** "Four more weigh-ins". */
export function moreWeighIns(n: number): string {
  return `${WORDS[n] ?? n} more weigh-in${n === 1 ? '' : 's'}`;
}

export const planetNames: Record<PlanetId, string> = {
  marathon: 'A marathon',
  panama: 'Panama Canal',
  space: 'Edge of space',
  suez: 'Suez Canal',
  country: 'Your country, end to end',
  through_moon: 'Through the Moon',
  around_moon: 'Around the Moon',
  great_wall: 'Great Wall, all of it',
  around_earth: 'Around the Earth',
};

/** 42.195 → "42.2 km", 3474.8 → "3,475 km". */
export function kmText(km: number): string {
  return km < 100 && !Number.isInteger(Math.round(km * 10) / 10) ? `${(Math.round(km * 10) / 10).toFixed(1)} km` : `${grouped(km)} km`;
}

/** The km under a Planet row, with the country it depends on. */
export function planetKmText(id: PlanetId, km: number | null, country: string | undefined): string {
  if (km === null) return 'Set your country in Labs';
  return id === 'country' && isCountry(country) ? `${kmText(km)} (${COUNTRIES[country].name})` : kmText(km);
}

const TOTAL_NAMES: Record<number, string> = {
  10_000: 'Ten thousand',
  50_000: 'Fifty thousand',
  100_000: '100,000 steps',
  250_000: 'Quarter million',
  500_000: 'Half a million',
  1_000_000: 'One million',
  2_000_000: 'Two million',
  3_000_000: 'Three million',
  4_000_000: 'Four million',
  5_000_000: 'Five million',
};
const KILO_NAMES: Record<number, string> = { 1: 'One kilo walked', 5: 'Five kilos walked', 10: 'Ten kilos walked' };

export function achievementName(a: Achievement): string {
  switch (a.kind) {
    case 'total':
      return TOTAL_NAMES[a.steps];
    case 'first_day':
      return `First ${grouped(a.steps)} day`;
    case 'days_over':
      return `${a.days} days over 5,000`;
    case 'kilos':
      return KILO_NAMES[a.kilos];
    case 'planet':
      return planetNames[a.place];
  }
}

/** The line under an achievement: what's done, or how far along it is. */
export function achievementProgress({ achievement: a, done, value, target }: AchievementState): string {
  if (done) return a.kind === 'planet' && target !== null ? `Done, ${kmText(target)}` : 'Done';
  if (a.hidden) return 'Keep walking';
  if (target === null) return 'Set your country in Labs';
  switch (a.kind) {
    case 'total':
      return `${grouped(value)} of ${grouped(target)} steps`;
    case 'first_day':
      return `Best day so far: ${grouped(value)}`;
    case 'days_over':
      return `${value} of ${target}. No streak needed.`;
    case 'kilos':
      return `${grouped(value)} of ${grouped(target)} calories`;
    case 'planet':
      return `${kmText(value)} of ${kmText(target)}`;
  }
}

/** The line under the headline of an unlock. */
export function unlockLine({ achievement: a, target }: AchievementState): string {
  switch (a.kind) {
    case 'total':
      return `${grouped(a.steps)} steps. You walked all of them.`;
    case 'first_day':
      return `${grouped(a.steps)} steps in one day.`;
    case 'days_over':
      return `${a.days} days of 5,000 steps or more. No streak needed.`;
    case 'kilos':
      return `${grouped(a.kilos * KCAL_PER_KG)} calories of walking.`;
    case 'planet':
      return target === null ? 'All of it, on foot.' : `${kmText(target)} on foot.`;
  }
}

/** Breaks a headline into two lines of about the same length, e.g. "Half a / million". */
export function twoLines(text: string): string[] {
  const words = text.split(' ');
  if (words.length < 2) return [text];
  let best = 1;
  const widest = (i: number) => Math.max(words.slice(0, i).join(' ').length, words.slice(i).join(' ').length);
  for (let i = 2; i < words.length; i++) if (widest(i) < widest(best)) best = i;
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

/** How long a change in the finish is, in the unit that reads best: "4 days", "5 weeks", "7 months", "3 years". */
export function spanText(days: number): string {
  const n = Math.abs(days);
  const unit = (count: number, word: string) => `${count} ${count === 1 ? word : `${word}s`}`;
  if (n < 10) return unit(Math.max(1, Math.round(n)), 'day');
  if (n < 9 * 7) return unit(Math.round(n / 7), 'week');
  if (n < 36 * DAYS_PER_MONTH) return unit(Math.round(n / DAYS_PER_MONTH), 'month');
  return unit(Math.round(n / (12 * DAYS_PER_MONTH)), 'year');
}

/** Food against now, for someone who doesn't count calories: "As now", "150 less", "50 more". */
export function foodShort(less: number): string {
  const n = round(Math.abs(less), 10);
  if (n === 0) return 'As now';
  return `${grouped(n)} ${less > 0 ? 'less' : 'more'}`;
}

/** "food as now", "150 less food", "50 more food". */
export function foodText(less: number): string {
  const short = foodShort(less);
  return short === 'As now' ? 'food as now' : `${short} food`;
}

/** Walking time for some steps, at about 100 a minute: "about 20 minutes". */
export function walkTime(steps: number): string {
  const minutes = steps / STEPS_PER_MINUTE;
  if (minutes < 7.5) return `about ${Math.max(1, Math.round(minutes))} minute${Math.round(minutes) === 1 ? '' : 's'}`;
  if (minutes < 90) return `about ${round(minutes, 5)} minutes`;
  const hours = Math.round(minutes / 30) / 2;
  return `about ${hours.toString().replace('.5', '½')} hours`;
}

/** An everyday walking pace. */
export const STEPS_PER_MINUTE = 100;
