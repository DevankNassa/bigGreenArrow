import { Redirect } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PaperPage } from '@/components/steps/paper-page';
import { Body, GroupTitle, StatRow } from '@/components/steps/parts';
import { Type } from '@/constants/theme';
import { useSteps } from '@/data/steps-context';
import { MAX_SUGGESTED_STEPS, WALK_EFF, shiftDays, walkingKcal, type Forecast } from '@/engine/steps';
import { useTheme } from '@/hooks/use-theme';
import { haptic } from '@/lib/haptics';
import { aboutWeight, grouped, walkTime } from '@/lib/steps-labels';
import {
  describePoint,
  finishAt,
  finishDays,
  finishMonth,
  nowPoint,
  planPatch,
  planPoint,
  soonerText,
  talksCalories,
  type PlanPoint,
} from '@/lib/steps-plan';

/** What would change the month, side by side, each one a tap from being the plan (SPEC §18). */
export default function ChoicesScreen() {
  const { on, overview } = useSteps();
  if (!on) return <Redirect href="/" />;
  if (overview?.forecast.status !== 'ok') return <Redirect href="/steps" />;
  return <ChoicesBody forecast={overview.forecast} />;
}

interface Choice {
  key: string;
  title: string;
  sub: string;
  point: PlanPoint;
}

const round = (n: number, to: number) => Math.round(n / to) * to;
const same = (a: PlanPoint, b: PlanPoint) => round(a.steps, 100) === round(b.steps, 100) && Math.abs(a.kcal - b.kcal) < 5;

/** "Half a day", "1 day", "2½ days". */
function halfDays(days: number): string {
  const n = Math.round(days * 2) / 2;
  if (n === 0) return 'Hardly';
  if (n === 0.5) return 'Half a day';
  const whole = Math.floor(n);
  return `${whole}${n > whole ? '½' : ''} ${n === 1 ? 'day' : 'days'}`;
}

function ChoicesBody({ forecast }: { forecast: Forecast }) {
  const theme = useTheme();
  const { prefs, unit, set } = useSteps();
  const { model, body, goalKg, floorKcal, basis } = forecast;
  const calories = talksCalories(prefs, model);
  const goalText = aboutWeight(goalKg, unit);

  const now = nowPoint(model);
  const planned = planPoint(prefs, model, floorKcal);
  const walkA = Math.min(MAX_SUGGESTED_STEPS, Math.ceil((now.steps + 1000) / 1000) * 1000);
  const walkB = Math.min(MAX_SUGGESTED_STEPS, walkA + 2000);
  const less = (n: number) => (calories ? `Eat ${n} fewer calories a day` : `Eat ${n} less a day`);

  const choices: Choice[] = [
    { key: 'now', title: 'As now', sub: describePoint(now, model, calories), point: now },
    { key: 'walk-a', title: `Walk ${grouped(walkA)} a day`, sub: `${walkTime(walkA - now.steps)} more a day`, point: { ...now, steps: walkA } },
    { key: 'walk-b', title: `Walk ${grouped(walkB)} a day`, sub: `${walkTime(walkB - now.steps)} more a day`, point: { ...now, steps: walkB } },
    { key: 'less-100', title: less(100), sub: 'About a spoon of oil, or two biscuits', point: { ...now, kcal: now.kcal - 100 } },
    { key: 'both', title: `${grouped(walkA)} steps and 100 less`, sub: 'Both of the first two', point: { kcal: now.kcal - 100, steps: walkA } },
    { key: 'less-200', title: less(200), sub: 'About a small chocolate bar', point: { ...now, kcal: now.kcal - 200 } },
  ].filter((c) => c.point.kcal >= floorKcal || c.key === 'now');
  if (planned && !choices.some((c) => same(c.point, planned))) {
    choices.push({ key: 'plan', title: 'Your plan', sub: describePoint(planned, model, calories), point: planned });
  }

  const rows = choices.map((c) => {
    const estimate = finishAt(model, body, goalKg, c.point);
    return { ...c, estimate, days: finishDays(estimate), mine: planned !== null && same(c.point, planned) };
  });
  const asNow = rows[0];
  const rest = rows.slice(1).sort((a, b) => b.days - a.days);
  const finite = rows.map((r) => r.days).filter(Number.isFinite);
  const longest = Math.max(1, ...finite);

  // One day off the plan, against the date it gives now.
  const stepKcal = walkingKcal(model.weightKg, model.kmPerStep) * WALK_EFF[1];
  const lazy = shiftDays(model, body, goalKg, basis, Math.max(0, basis.steps - 2000) * stepKcal);
  const feast = shiftDays(model, body, goalKg, basis, 1000);
  const walkBack = round(1000 / stepKcal, 1000);

  return (
    <PaperPage title="What changes it" subtitle={`When you’d reach ${goalText}. Tap one to make it your plan.`}>
      <View accessibilityRole="list">
        {[asNow, ...rest].map((r, i, all) => {
          const reaches = Number.isFinite(r.days);
          const when = reaches
            ? finishMonth(model, r.days)
            : r.estimate.kind === 'levels_off'
              ? `Near ${aboutWeight(r.estimate.levelOffKg, unit)}`
              : 'Never';
          const change = r.key === 'now' ? (reaches ? '' : 'Levels off') : soonerText(asNow.days, r.days);
          const width = reaches ? Math.max(4, (r.days / longest) * 100) : 100;
          return (
            <Pressable
              key={r.key}
              accessibilityRole="button"
              accessibilityLabel={[r.title, when, change, r.mine ? 'Your plan' : ''].filter(Boolean).join(', ')}
              accessibilityHint={r.mine ? undefined : 'Makes this your plan'}
              onPress={() => {
                if (r.mine) return;
                haptic('tap');
                set(planPatch(r.point, model, calories));
              }}
              style={({ pressed }) => [
                styles.row,
                { borderTopColor: theme.text, opacity: pressed ? 0.6 : 1 },
                i === all.length - 1 && { borderBottomWidth: 2, borderBottomColor: theme.text },
              ]}>
              <View style={styles.rowTop}>
                <View style={styles.flex}>
                  <View style={styles.titleRow}>
                    <Text style={[styles.title, { color: theme.text }]}>{r.title}</Text>
                    {r.mine && <Text style={[styles.badge, { backgroundColor: theme.ink, color: theme.onInk }]}>YOUR PLAN</Text>}
                  </View>
                  <Text style={[styles.sub, { color: theme.textSecondary }]}>{r.sub}</Text>
                </View>
                <View style={styles.right}>
                  <Text style={[styles.title, { color: reaches ? theme.text : theme.warn }]}>{when}</Text>
                  {change !== '' && (
                    <Text style={[styles.change, { color: change.includes('later') || !reaches ? theme.warn : theme.accent }]}>{change}</Text>
                  )}
                </View>
              </View>
              <View
                style={[
                  styles.bar,
                  { width: `${width}%`, backgroundColor: r.key === 'now' ? theme.textSecondary : reaches ? theme.accent : theme.warn },
                ]}
              />
            </Pressable>
          );
        })}
      </View>
      <Body small>Shorter bar, sooner. Food is against what your weigh-ins say you eat now, so nothing needs logging.</Body>

      {lazy !== null && feast !== null && (
        <View>
          <GroupTitle>One day off</GroupTitle>
          <StatRow label="A lazy day, 2,000 steps" value={`${halfDays(lazy)} later`} ruled={false} />
          <StatRow label={calories ? 'A feast, 1,000 calories extra' : 'A feast, about 1,000 extra'} value={`${halfDays(feast)} later`} />
          <StatRow label="To walk the feast back" value={`About ${grouped(walkBack)} steps`} last />
        </View>
      )}
      <Body small>A rough guide, not medical advice.</Body>
    </PaperPage>
  );
}

const styles = StyleSheet.create({
  row: { borderTopWidth: 2, paddingVertical: 10, gap: 8 },
  rowTop: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  title: { fontFamily: Type.bold, fontSize: 16, lineHeight: 21 },
  sub: { fontFamily: Type.medium, fontSize: 13, lineHeight: 18 },
  right: { alignItems: 'flex-end' },
  change: { fontFamily: Type.bold, fontSize: 13, lineHeight: 18 },
  badge: { fontFamily: Type.bold, fontSize: 11, letterSpacing: 0.6, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5, overflow: 'hidden' },
  bar: { height: 8 },
});
