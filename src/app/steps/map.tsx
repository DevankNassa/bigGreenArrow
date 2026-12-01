import { Redirect } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Body, GroupTitle, HeroHeadline, HeroLine, HeroPage } from '@/components/steps/parts';
import { TimeMapChart, type MapPoint } from '@/components/steps/time-map-chart';
import { Stepper } from '@/components/stepper';
import { HeroAccent, Type } from '@/constants/theme';
import { useSteps } from '@/data/steps-context';
import {
  basisAt,
  estimate,
  inferredKcal,
  lastTwoWeeks,
  losing,
  remaining,
  timeMap,
  weeklyPoints,
  type Estimate,
  type Forecast,
} from '@/engine/steps';
import { useTheme } from '@/hooks/use-theme';
import { addDays } from '@/lib/dates';
import { haptic } from '@/lib/haptics';
import { aboutWeight, grouped, monthYear, stepsLeft, timeLeft } from '@/lib/steps-labels';

const WEEKS = 6;
const KCAL_STEP = 10;
const STEPS_STEP = 100;

const snap = (n: number, to: number) => Math.round(n / to) * to;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Calories eaten against steps a day, colored by months to the goal (SPEC §18). */
export default function MapScreen() {
  const { on, overview } = useSteps();
  if (!on) return <Redirect href="/" />;
  if (overview?.forecast.status !== 'ok') return <Redirect href="/steps" />;
  return <MapBody forecast={overview.forecast} />;
}

function MapBody({ forecast }: { forecast: Forecast }) {
  const theme = useTheme();
  const { prefs, days, series, today, unit, set } = useSteps();
  const { model, body, goalKg, floorKcal, elapsedDays } = forecast;

  const weeks = weeklyPoints(
    days ?? [],
    today,
    WEEKS,
    model.logged ? undefined : (end) => inferredKcal(series, days ?? [], body, model.kmPerStep, end),
  );
  const recent = lastTwoWeeks(days ?? [], today);
  const now: MapPoint = {
    kcal: (model.logged ? recent.kcal : null) ?? model.now.kcal[1],
    steps: recent.steps ?? model.now.steps,
  };
  const hasPlan = prefs.caloriePlan !== undefined || prefs.stepPlan !== undefined;
  const planned: MapPoint = { kcal: prefs.caloriePlan ?? now.kcal, steps: prefs.stepPlan ?? now.steps };
  const map = timeMap(model, body, goalKg, floorKcal, [...weeks, now, planned]);

  const [k0, k1] = map.bounds.kcal;
  const [s0, s1] = map.bounds.steps;
  /** On the map's grid, and never below the calorie floor. */
  const allowed = (p: MapPoint): MapPoint => ({
    kcal: clamp(snap(p.kcal, KCAL_STEP), Math.max(floorKcal, k0), k1 - KCAL_STEP),
    steps: clamp(snap(p.steps, STEPS_STEP), s0, s1),
  });
  const [chosen, setChosen] = useState<MapPoint | null>(null);
  const [scrolls, setScrolls] = useState(true);
  const puck = allowed(chosen ?? (hasPlan ? planned : now));
  const same = (a: MapPoint, b: MapPoint) => a.kcal === b.kcal && a.steps === b.steps;
  const onPlan = hasPlan && same(puck, allowed(planned));
  const onNow = same(puck, allowed(now));

  function move(p: MapPoint) {
    const next = allowed(p);
    if (same(next, puck)) return;
    haptic('tick');
    setChosen(next);
  }

  const at = (p: MapPoint): Estimate => estimate(model, body, goalKg, basisAt(model, p.kcal, p.steps));
  const result = at(puck);
  const what = `${grouped(puck.kcal)} calories, ${grouped(puck.steps)} steps a day`;
  const reaches = result.kind === 'reaches' ? result : null;
  const left = reaches && remaining(reaches.days, elapsedDays);
  const date = reaches ? monthYear(addDays(model.date, Math.round(reaches.days.mid))) : 'Levels off';
  const sub = left
    ? `${timeLeft(left)} · ${stepsLeft({ lo: left.lo * puck.steps, mid: left.mid * puck.steps, hi: left.hi * puck.steps })} steps left · ${what}`
    : result.kind === 'levels_off'
      ? `${losing(result, model) ? `Near ${aboutWeight(result.levelOffKg, unit)}` : 'No loss from here'} at ${what}. Drag left or up.`
      : '';

  /** Days sooner at another point, or why there's no number. */
  const sooner = (p: MapPoint) => {
    const other = at(p);
    if (!reaches || other.kind !== 'reaches') return '–';
    const days = Math.round(reaches.days.mid - other.days.mid);
    return `${grouped(days)} ${days === 1 ? 'day' : 'days'}`;
  };

  return (
    <HeroPage
      color={theme.heroBlock}
      title="Reach your goal"
      scrollEnabled={scrolls}
      hero={
        <>
          <View style={styles.head}>
            <HeroHeadline lines={[date]} size={48} dot={HeroAccent} />
            <View style={styles.sub}>
              <HeroLine soft>{sub}</HeroLine>
            </View>
          </View>
          <TimeMapChart
            map={map}
            weeks={weeks}
            plan={puck}
            onMove={move}
            onDragging={(dragging) => setScrolls(!dragging)}
            accessibilityLabel={
              `Map of calories eaten against steps a day. Color shows months to the goal. Your plan: ${what}. ` +
              `${date}. ${sub} Use the calories and steps controls below to move it.`
            }
          />
        </>
      }
      actions={
        <>
          <View style={styles.action}>
            <Button
              variant={onPlan ? 'primary' : 'outline'}
              label="My plan"
              disabled={!hasPlan}
              accessibilityState={{ selected: onPlan, disabled: !hasPlan }}
              onPress={() => setChosen(planned)}
            />
          </View>
          <View style={styles.action}>
            <Button
              variant={onNow && !onPlan ? 'primary' : 'outline'}
              label="My last 2 weeks"
              accessibilityState={{ selected: onNow }}
              onPress={() => setChosen(now)}
            />
          </View>
        </>
      }>
      <View style={styles.paper}>
        <GroupTitle>What each thing buys you</GroupTitle>
        <View style={styles.tiles}>
          <Tile
            value={puck.kcal - 100 < floorKcal ? 'at floor' : sooner({ ...puck, kcal: puck.kcal - 100 })}
            label="sooner, for 100 fewer calories a day"
          />
          <Tile value={sooner({ ...puck, steps: puck.steps + 1000 })} label="sooner, for 1,000 more steps a day" />
        </View>
        <Stepper
          label="Calories a day"
          value={puck.kcal}
          step={50}
          min={Math.max(floorKcal, k0)}
          max={k1 - KCAL_STEP}
          format={grouped}
          onChange={(kcal) => move({ ...puck, kcal })}
        />
        <Stepper
          label="Steps a day"
          value={puck.steps}
          step={500}
          min={s0}
          max={s1}
          format={grouped}
          onChange={(steps) => move({ ...puck, steps })}
        />
        {!onPlan && (
          <Button
            variant="secondary"
            label="Make this my plan"
            onPress={() => {
              haptic('tap');
              set({ caloriePlan: puck.kcal, stepPlan: puck.steps });
            }}
          />
        )}
        <Body small>
          The plan can’t go below {grouped(floorKcal)} calories here. Talk to a doctor before going lower.
        </Body>
      </View>
    </HeroPage>
  );
}

function Tile({ value, label }: { value: string; label: string }) {
  const theme = useTheme();
  return (
    <View accessible accessibilityLabel={`${value} ${label}`} style={[styles.tile, { borderTopColor: theme.text }]}>
      <Text style={[styles.tileValue, { color: theme.text }]}>{value}</Text>
      <Text style={[styles.tileLabel, { color: theme.textSecondary }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { marginTop: 12, gap: 4 },
  sub: { minHeight: 38 },
  action: { flex: 1 },
  paper: { gap: 14, paddingTop: 6 },
  tiles: { flexDirection: 'row', gap: 14 },
  tile: { flex: 1, borderTopWidth: 2, paddingTop: 8 },
  tileValue: { fontFamily: Type.display, fontSize: 24, lineHeight: 30, letterSpacing: -0.5 },
  tileLabel: { fontFamily: Type.semiBold, fontSize: 13, lineHeight: 17 },
});
