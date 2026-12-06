import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PathChart } from '@/components/steps/path-chart';
import { Body, GroupTitle, HeroLine, HeroPage, StatRow } from '@/components/steps/parts';
import { HeroAccent, Type } from '@/constants/theme';
import { useSteps } from '@/data/steps-context';
import { fromKg, dayNumber } from '@/engine';
import {
  baseKcal,
  loggedKcal,
  pathAt,
  shiftDays,
  trendKgOn,
  walkingKcal,
  WALK_EFF,
  type ActivityDay,
  type Forecast,
} from '@/engine/steps';
import { useTheme } from '@/hooks/use-theme';
import { addDays } from '@/lib/dates';
import { aboutSteps, grouped, monthYear, shiftText } from '@/lib/steps-labels';

/** Past trend shown before today. */
const PAST_DAYS = 42;
const FUEL_DAYS = 14;
const NEVER_HORIZON = 730;

/** Where weight is heading, and what went in and out lately (SPEC §18). */
export default function PathScreen() {
  const { on, overview } = useSteps();
  if (!on) return <Redirect href="/" />;
  if (overview?.forecast.status !== 'ok') return <Redirect href="/steps" />;
  return <PathBody forecast={overview.forecast} />;
}

function PathBody({ forecast }: { forecast: Forecast }) {
  const theme = useTheme();
  const { series, today, unit } = useSteps();
  const { model, body, goalKg, basis, estimate, elapsedDays } = forecast;
  const [scrolls, setScrolls] = useState(true);

  const finish = estimate.kind === 'reaches' ? estimate.days.mid - elapsedDays : null;
  // To a little past the slow end, or as far as is worth looking.
  const slow = estimate.kind === 'reaches' ? estimate.days.hi - elapsedDays : Infinity;
  const horizon = Math.round(
    finish === null ? NEVER_HORIZON : Math.max(60, slow === Infinity ? finish * 1.5 : slow * 1.06),
  );
  const [picked, setPicked] = useState<number | null>(null);
  const day = Math.round(Math.max(0, Math.min(horizon, picked ?? horizon / 2)));
  const kgAt = (d: number) => pathAt(model, body, basis, d + elapsedDays);
  const there = kgAt(day);
  const w = (kg: number, digits: number) => fromKg(kg, unit).toFixed(digits);
  const [light, heavy] = [w(there.lo, 0), w(there.hi, 0)];
  const when = day === 0 ? 'Today' : monthYear(addDays(today, day));
  const text = `About ${w(there.mid, 1)} ${unit} (${light === heavy ? `${w(there.lo, 1)}–${w(there.hi, 1)}` : `${light}–${heavy}`}) · ${aboutSteps(day * basis.steps)} more steps`;

  const past = series
    .filter((p) => p.day >= dayNumber(today) - PAST_DAYS)
    .map((p) => ({ day: p.day - dayNumber(today), kg: p.trendKg }));

  return (
    <HeroPage
      color={theme.heroBlock}
      title="Your path"
      scrollEnabled={scrolls}
      hero={
        <>
          <Text style={styles.date}>{when.toUpperCase()}</Text>
          <View style={styles.text}>
            <HeroLine soft>{text}</HeroLine>
          </View>
          <PathChart
            past={past}
            kgAt={kgAt}
            goalKg={goalKg}
            horizon={horizon}
            finishDay={finish}
            day={day}
            unit={unit}
            accessibilityLabel={`Weight so far and the estimated path to the goal. ${when}. ${text}`}
            onScrub={(d) => setPicked(d)}
            onDragging={(dragging) => setScrolls(!dragging)}
          />
        </>
      }>
      <Fuel forecast={forecast} />
    </HeroPage>
  );
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const weekday = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return WEEKDAYS[new Date(y, m - 1, d).getDay()];
};

const BAR_H = 142;

/** What was eaten against what was burned, the last 14 full days. */
function Fuel({ forecast }: { forecast: Forecast }) {
  const theme = useTheme();
  const { days, series, today, prefs } = useSteps();
  const { model, body, goalKg, basis } = forecast;
  const [picked, setPicked] = useState<string | null>(null);

  const byDate = new Map((days ?? []).map((d) => [d.date, d]));
  const shown = Array.from({ length: FUEL_DAYS }, (_, i): ActivityDay => {
    const date = addDays(today, i - FUEL_DAYS);
    return byDate.get(date) ?? { date };
  });
  const fuel = shown.map((d) => {
    const kg = trendKgOn(series, d.date) ?? model.weightKg;
    const rest = baseKcal(kg, body) + model.offset[1];
    const walk = WALK_EFF[1] * walkingKcal(kg, d.km ?? (d.steps ?? 0) * model.kmPerStep);
    return { date: d.date, eaten: loggedKcal(d), some: d.kcal, rest, walk, burned: rest + walk };
  });
  const logged = fuel.filter((f) => f.eaten !== null);

  if (logged.length === 0) {
    return (
      <View style={styles.fuel}>
        <GroupTitle>Fuel, last 14 days</GroupTitle>
        {prefs.countsCalories ? (
          <Body small>
            No calories in Apple Health for these days. If a food app writes them there, allow Big Green Arrow to
            read Dietary Energy in the Health app under Sharing → Apps.
          </Body>
        ) : (
          <>
            <Body small>Calories from Health are off.</Body>
            <StatRow label="Labs settings" last onPress={() => router.push('/settings/labs')} />
          </>
        )}
      </View>
    );
  }

  const most = Math.max(...fuel.map((f) => Math.max(f.burned, f.eaten ?? 0)));
  const px = (kcal: number) => (kcal / most) * BAR_H;
  const selected = fuel.find((f) => f.date === picked) ?? logged[logged.length - 1];

  const detail = () => {
    const name = weekday(selected.date);
    if (selected.eaten === null) {
      return selected.some
        ? `${name}: only ${grouped(selected.some)} calories logged, so this day isn't counted.`
        : `${name}: no calories logged, so this day isn't counted.`;
    }
    const diff = selected.eaten - selected.burned;
    const shift = shiftDays(model, body, goalKg, basis, diff);
    return (
      `${name}: ate ${grouped(selected.eaten)}, burned ${grouped(selected.burned)} ` +
      `(rest ${grouped(selected.rest)}, walking ${grouped(selected.walk)}). ` +
      `${grouped(Math.abs(diff))} ${diff > 0 ? 'over' : 'under'}${shift === null ? '' : `: ${shiftText(shift)}`}.`
    );
  };

  return (
    <View style={styles.fuel}>
      <GroupTitle>Fuel, last 14 days</GroupTitle>
      <View style={styles.bars}>
        {fuel.map((f) => {
          const on = f.date === selected.date;
          const over = f.eaten !== null && f.eaten > f.burned;
          return (
            <Pressable
              key={f.date}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={
                f.eaten === null
                  ? `${weekday(f.date)}, no calories logged`
                  : `${weekday(f.date)}, ate ${grouped(f.eaten)}, burned ${grouped(f.burned)}`
              }
              onPress={() => setPicked(f.date)}
              style={styles.barSlot}>
              <View style={[styles.bar, on && { borderColor: theme.text }]}>
                {f.eaten === null ? (
                  // No log: an empty slot as tall as that day's burn, not a zero.
                  <View style={[styles.empty, { height: px(f.burned), borderColor: theme.textSecondary }]} />
                ) : (
                  <>
                    <View
                      style={[
                        styles.barTop,
                        { height: px(Math.abs(f.burned - f.eaten)), backgroundColor: over ? theme.warn : HeroAccent },
                      ]}
                    />
                    <View style={[styles.barEaten, { height: px(Math.min(f.eaten, f.burned)), backgroundColor: theme.text }]} />
                  </>
                )}
              </View>
              <Text style={[styles.barDay, { color: theme.textSecondary }]}>{weekday(f.date)[0]}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.legend}>
        <Legend color={theme.text} label="Eaten" />
        <Legend color={HeroAccent} label="Left unspent" />
        <Legend color={theme.warn} label="Over burn" />
        <Legend color={theme.backgroundSelected} hollow label="Not logged" />
      </View>
      <View style={[styles.detail, { borderColor: theme.text }]}>
        <Text style={[styles.detailText, { color: theme.text }]}>{detail()}</Text>
      </View>
    </View>
  );
}

function Legend({ color, label, hollow = false }: { color: string; label: string; hollow?: boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.legendItem}>
      <View style={[styles.swatch, hollow ? { borderWidth: 2, borderColor: color } : { backgroundColor: color }]} />
      <Text style={[styles.legendText, { color: theme.textSecondary }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  date: { fontFamily: Type.display, fontSize: 30, lineHeight: 34, letterSpacing: -0.6, color: '#FFFFFF', marginTop: 12 },
  text: { minHeight: 20 },
  fuel: { gap: 8, paddingTop: 6 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: BAR_H + 34 },
  barSlot: { flex: 1, justifyContent: 'flex-end', height: BAR_H + 34 },
  // The border is the selection; it's always there so nothing moves.
  bar: { borderWidth: 2, borderColor: 'transparent', borderRadius: 6, padding: 1 },
  barTop: { borderTopLeftRadius: 3, borderTopRightRadius: 3, marginBottom: 2 },
  barEaten: { borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
  empty: { borderWidth: 2, borderStyle: 'dashed', borderRadius: 4, opacity: 0.4 },
  barDay: { fontFamily: Type.semiBold, fontSize: 12, lineHeight: 16, textAlign: 'center', paddingTop: 4 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  legendText: { fontFamily: Type.semiBold, fontSize: 12, lineHeight: 16 },
  detail: { borderWidth: 2, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 14, minHeight: 64, marginTop: 4 },
  detailText: { fontFamily: Type.semiBold, fontSize: 14, lineHeight: 20 },
});
