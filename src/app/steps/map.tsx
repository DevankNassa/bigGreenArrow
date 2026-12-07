import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { PaperPage } from '@/components/steps/paper-page';
import { Body, HeroHeadline, HeroLine, HeroPage, Kicker } from '@/components/steps/parts';
import { MapKey, TimeMapChart, type MapPoint } from '@/components/steps/time-map-chart';
import { Stepper } from '@/components/stepper';
import { HeroAccent, Type } from '@/constants/theme';
import { useSteps } from '@/data/steps-context';
import { losing, timeMap, type Forecast, type ForecastState } from '@/engine/steps';
import { useTheme } from '@/hooks/use-theme';
import { haptic } from '@/lib/haptics';
import { aboutWeight, foodShort, grouped, moreWeighIns } from '@/lib/steps-labels';
import {
  againstNow,
  describePoint,
  finishAt,
  finishDays,
  finishMonth,
  nowPoint,
  planPatch,
  planPoint,
  soonerText,
  talksCalories,
} from '@/lib/steps-plan';

const KCAL_STEP = 10;
const STEPS_STEP = 100;

const snap = (n: number, to: number) => Math.round(n / to) * to;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Steps a day across, food up the side, colored by months to the goal (SPEC §18). */
export default function MapScreen() {
  const { on, overview } = useSteps();
  if (!on) return <Redirect href="/" />;
  if (overview?.forecast.status !== 'ok') return <NotYet forecast={overview?.forecast ?? null} />;
  return <MapBody forecast={overview.forecast} />;
}

/** Until there's a forecast, what the map is waiting for, and the one thing that helps. */
function NotYet({ forecast }: { forecast: ForecastState | null }) {
  const { openHealthSettings } = useSteps();
  const go = (href: '/log' | '/steps/setup' | '/settings/goal') => () => router.push(href);
  let text = 'Reading your steps from Apple Health…';
  let action: { label: string; onPress: () => void } | null = null;
  switch (forecast?.status) {
    case 'too_little':
      text = `The map draws itself after ${moreWeighIns(forecast.needed - forecast.weighIns).toLowerCase()}. It needs about two weeks of weigh-ins to see how fast you lose, with or without calorie data.`;
      action = { label: '+ Log weight', onPress: go('/log') };
      break;
    case 'no_profile':
      text = 'The map needs your height, year born and sex, for the resting burn.';
      action = { label: 'Finish setting up', onPress: go('/steps/setup') };
      break;
    case 'no_goal':
      text = 'The map is for a weight-loss goal with a goal weight.';
      action = { label: 'Set a goal', onPress: go('/settings/goal') };
      break;
    case 'no_steps':
      text = 'The map needs a few days of steps. No steps came from Apple Health, so check that Big Green Arrow can read them.';
      action = { label: 'Open Health', onPress: openHealthSettings };
      break;
    case 'reached':
      text = 'You’re at your goal weight, so there’s nothing left to map.';
      break;
  }
  return (
    <PaperPage title="Time map" subtitle="Steps a day across, food up the side, coloured by months to your goal.">
      <Body>{text}</Body>
      {action && <Button label={action.label} onPress={action.onPress} />}
    </PaperPage>
  );
}

function MapBody({ forecast }: { forecast: Forecast }) {
  const theme = useTheme();
  const { prefs, unit, set } = useSteps();
  const { model, body, goalKg, floorKcal } = forecast;
  const calories = talksCalories(prefs, model);

  const now = nowPoint(model);
  const planned = planPoint(prefs, model, floorKcal);
  const map = timeMap(model, body, goalKg, floorKcal, planned ? [now, planned] : [now]);

  const [k0, k1] = map.bounds.kcal;
  const [s0, s1] = map.bounds.steps;
  /** On the map's grid, and never below the calorie floor. */
  const allowed = (p: MapPoint): MapPoint => ({
    kcal: clamp(snap(p.kcal, KCAL_STEP), Math.max(floorKcal, k0), k1 - KCAL_STEP),
    steps: clamp(snap(p.steps, STEPS_STEP), s0, s1),
  });
  const [chosen, setChosen] = useState<MapPoint | null>(null);
  const [scrolls, setScrolls] = useState(true);
  const puck = allowed(chosen ?? planned ?? now);
  const same = (a: MapPoint, b: MapPoint) => a.kcal === b.kcal && a.steps === b.steps;
  const onPlan = planned !== null && same(puck, allowed(planned));
  const onNow = same(puck, allowed(now));

  function move(p: MapPoint) {
    const next = allowed(p);
    if (same(next, puck)) return;
    haptic('tick');
    setChosen(next);
  }

  const result = finishAt(model, body, goalKg, puck);
  const days = finishDays(result);
  const nowDays = finishDays(finishAt(model, body, goalKg, now));
  const what = describePoint(puck, model, calories);
  const date = Number.isFinite(days) ? finishMonth(model, days) : 'Levels off';
  const compare =
    result.kind === 'levels_off'
      ? losing(result, model)
        ? `Near ${aboutWeight(result.levelOffKg, unit)} at this. Go up or right.`
        : 'No loss at this. Go up or right.'
      : againstNow(days, nowDays);
  const compareColor = !Number.isFinite(days) || compare.includes('later') ? theme.warn : HeroAccent;

  const gain = (p: MapPoint) => soonerText(days, finishDays(finishAt(model, body, goalKg, p)));
  const atFloor = puck.kcal - 100 < floorKcal;
  const goalText = aboutWeight(goalKg, unit);

  const words = calories
    ? { now: `NOW · ${grouped(snap(now.kcal, 10))} CALORIES`, less: '↑ FEWER CALORIES', floor: `UNDER ${grouped(floorKcal)}` }
    : { now: 'FOOD AS NOW', less: '↑ LESS FOOD', floor: 'TOO LITTLE FOOD' };
  const foodValue = (kcal: number) => (calories ? grouped(kcal) : foodShort(now.kcal - kcal));

  return (
    <HeroPage
      color={theme.heroBlock}
      scrollEnabled={scrolls}
      hero={
        <>
          <Kicker>{`${goalText} in`}</Kicker>
          <View accessibilityLiveRegion="polite">
            <HeroHeadline lines={[date]} size={48} dot={HeroAccent} />
            <Text style={[styles.compare, { color: compareColor }]}>{compare}</Text>
            <HeroLine soft>{what}</HeroLine>
          </View>
          <TimeMapChart
            map={map}
            now={now}
            plan={puck}
            words={words}
            onMove={move}
            onDragging={(dragging) => setScrolls(!dragging)}
            accessibilityLabel={
              `Map of steps a day across and food up the side. Color shows months to ${goalText}; up and right is sooner. ` +
              `Chosen: ${what}, ${date}. ${compare}. Use the steps and food controls below to move it.`
            }
          />
        </>
      }
      actions={
        <>
          <View style={styles.action}>
            <Button
              variant={onNow ? 'primary' : 'outline'}
              label="As now"
              accessibilityState={{ selected: onNow }}
              onPress={() => setChosen(now)}
            />
          </View>
          <View style={styles.action}>
            <Button
              variant={onPlan && !onNow ? 'primary' : 'outline'}
              label="My plan"
              disabled={!planned}
              accessibilityState={{ selected: onPlan, disabled: !planned }}
              onPress={() => planned && setChosen(planned)}
            />
          </View>
        </>
      }>
      <View style={styles.paper}>
        <MapKey map={map} title={`Months to ${goalText}`} />
        <View style={styles.tiles}>
          <Tile
            value={atFloor ? 'At the floor' : gain({ ...puck, kcal: puck.kcal - 100 })}
            label={calories ? 'for 100 fewer calories a day' : 'for 100 less food a day, about a spoon of oil'}
          />
          <Tile value={gain({ ...puck, steps: puck.steps + 1000 })} label="for 1,000 more steps a day, about 10 minutes" />
        </View>
        <Stepper
          label="Steps a day"
          value={puck.steps}
          step={500}
          min={s0}
          max={s1}
          format={grouped}
          onChange={(steps) => move({ ...puck, steps })}
        />
        <Stepper
          label={calories ? 'Calories a day' : 'Food a day'}
          value={puck.kcal}
          step={50}
          min={Math.max(floorKcal, k0)}
          max={k1 - KCAL_STEP}
          format={foodValue}
          onChange={(kcal) => move({ ...puck, kcal })}
        />
        {!onPlan && (
          <Button
            label="Make this my plan"
            onPress={() => {
              haptic('tap');
              set(planPatch(puck, model, calories));
            }}
          />
        )}
        <Body small>
          {calories
            ? `The plan can’t go below ${grouped(floorKcal)} calories here. Talk to a doctor before going lower.`
            : '“As now” is what your weigh-ins say you eat, so nothing needs logging. 100 less is about a spoon of oil or two biscuits a day. The map stops before too little food.'}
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
  compare: { fontFamily: Type.bold, fontSize: 15, lineHeight: 20, marginTop: 4 },
  action: { flex: 1 },
  paper: { gap: 14, paddingTop: 10 },
  tiles: { flexDirection: 'row', gap: 14 },
  tile: { flex: 1, borderTopWidth: 2, paddingTop: 8 },
  tileValue: { fontFamily: Type.display, fontSize: 22, lineHeight: 27, letterSpacing: -0.5 },
  tileLabel: { fontFamily: Type.semiBold, fontSize: 13, lineHeight: 17 },
});
