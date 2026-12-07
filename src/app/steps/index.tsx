import { Redirect, router, useIsFocused, type Href } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Body, HeroBar, HeroLine, HeroNumber, HeroPage, Kicker, Lead, StatRow } from '@/components/steps/parts';
import { StepsTabBar } from '@/components/steps/tab-bar';
import { HeroColors, Type } from '@/constants/theme';
import { useSteps } from '@/data/steps-context';
import { achievementStates, losing, type Forecast, type StepsOverview } from '@/engine/steps';
import { useTheme } from '@/hooks/use-theme';
import { aboutWeight, grouped, moreWeighIns, walkTime, weekShift } from '@/lib/steps-labels';
import { dailyGoal, describePoint, finishMonth, lastWeek, nowPoint, planPoint, talksCalories } from '@/lib/steps-plan';
import { pendingUnlocks } from '@/lib/unlocks';

/** Past this, the estimate still says it is rough. */
const ROUGH_SD_KCAL = 100;

const UNLOCK_DELAY_MS = 600;

/** Today's steps against the daily goal, then the month the goal weight is reached (SPEC §18). */
export default function StepsScreen() {
  const theme = useTheme();
  const { on, overview, prefs, demo, error, loading, refresh, openHealthSettings } = useSteps();
  const focused = useIsFocused();

  const celebrated = prefs.celebrated;
  const unlocks = overview ? pendingUnlocks(overview.totals, prefs.country, celebrated, demo).length : 0;
  useEffect(() => {
    if (!focused || unlocks === 0) return;
    // Once this screen has slid in, so the two transitions don't run into each other.
    const timer = setTimeout(() => router.push('/steps/unlocked'), UNLOCK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [focused, unlocks]);

  if (!on) return <Redirect href="/" />;
  const tabs = <StepsTabBar current="steps" />;

  if (!overview) {
    return (
      <HeroPage
        back={false}
        color={theme.heroBlock}
        hero={
          <>
            <Kicker>Today</Kicker>
            <HeroNumber value="–" label="Steps are loading" />
          </>
        }
        actions={error ? <Wide label="Try again" onPress={() => refresh()} /> : undefined}
        footer={tabs}>
        <Body>{error ? `Couldn't read your steps: ${error}` : loading ? 'Reading your steps…' : ''}</Body>
      </HeroPage>
    );
  }

  const { totals, forecast } = overview;

  // iOS never says a read was denied: no steps at all looks just like that.
  if (!totals.any) {
    return (
      <HeroPage
        back={false}
        color={HeroColors.gray.block}
        hero={
          <>
            <Kicker>Today</Kicker>
            <HeroNumber value="0" />
          </>
        }
        actions={<Wide label="Open Health" onPress={openHealthSettings} />}
        footer={tabs}>
        <View style={styles.message}>
          <Lead>No steps yet, check permissions</Lead>
          <Body>
            Carry your phone for a bit, or allow Big Green Arrow to read Steps in the Health app under Sharing →
            Apps.
          </Body>
        </View>
      </HeroPage>
    );
  }

  const model = forecast.status === 'ok' ? forecast.model : null;
  const goalSteps = dailyGoal(prefs, model);
  const togo = goalSteps === null ? 0 : goalSteps - totals.today;
  return (
    <HeroPage
      back={false}
      color={theme.heroBlock}
      footer={tabs}
      hero={
        <>
          <Kicker>Today</Kicker>
          <HeroNumber
            value={grouped(totals.today)}
            unit={goalSteps === null ? '' : `/ ${grouped(goalSteps)}`}
            label={`${grouped(totals.today)} steps today${goalSteps === null ? '' : ` of ${grouped(goalSteps)}`}`}
          />
          {goalSteps !== null && (
            <HeroBar
              fraction={totals.today / goalSteps}
              label={`${Math.round((totals.today / goalSteps) * 100)} percent of today’s goal`}
            />
          )}
          <HeroLine soft>
            {goalSteps === null
              ? `${grouped(totals.week)} this week`
              : togo > 0
                ? `${grouped(togo)} to go, ${walkTime(togo)} of walking`
                : `Done for today${togo < 0 ? `, ${grouped(-togo)} over` : ''}. Every extra step still counts.`}
          </HeroLine>
        </>
      }>
      <CalorieQuestion />
      <Goal overview={overview} />
      <View style={styles.rows}>
        {forecast.status === 'ok' && <WeekRow forecast={forecast} />}
        <StatRow label="Time map" onPress={() => router.push('/steps/map')} />
        <StatRow label="Walked so far" value={grouped(totals.steps)} onPress={() => router.push('/steps/walked')} />
        <Achievements overview={overview} />
      </View>
      {model && model.sdKcal > ROUGH_SD_KCAL && (
        <Body small>Rough for now. It gets steadier over about eight weeks of weigh-ins.</Body>
      )}
    </HeroPage>
  );
}

function Wide({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <View style={styles.wide}>
      <Button label={label} onPress={onPress} />
    </View>
  );
}

/** For someone who had Steps before the setup asked: one tap to say whether they count calories. */
function CalorieQuestion() {
  const theme = useTheme();
  const { prefs, set } = useSteps();
  if (prefs.setUp || prefs.countsCalories !== undefined) return null;
  return (
    <View style={[styles.question, { backgroundColor: theme.backgroundElement }]}>
      <Text accessibilityRole="header" style={[styles.questionTitle, { color: theme.text }]}>
        Do you count calories?
      </Text>
      <Text style={[styles.questionBody, { color: theme.textSecondary }]}>
        If not, Steps reads what you eat from your weigh-ins and never shows a calorie number.
      </Text>
      <View style={styles.questionRow}>
        <View style={styles.flex}>
          <Button label="No, I just eat" onPress={() => set({ countsCalories: false })} />
        </View>
        <View style={styles.flex}>
          <Button variant="outline" label="Yes, I do" onPress={() => set({ countsCalories: true })} />
        </View>
      </View>
    </View>
  );
}

/** The month the goal weight is reached, or what stands in its way. */
function Goal({ overview }: { overview: StepsOverview }) {
  const theme = useTheme();
  const { unit, goal, prefs } = useSteps();
  const { forecast } = overview;
  const goalText = goal.targetKg === undefined ? 'your goal' : aboutWeight(goal.targetKg, unit);
  const go = (href: Href) => () => router.push(href);

  switch (forecast.status) {
    case 'too_little': {
      const left = forecast.needed - forecast.weighIns;
      return (
        <View style={styles.goal}>
          <Text style={[styles.kicker, { color: theme.text }]}>{`The month you reach ${goalText} shows in`}</Text>
          <Text accessibilityRole="header" style={[styles.big, { color: theme.text }]}>
            {moreWeighIns(left).toUpperCase()}
          </Text>
          <View
            accessible
            accessibilityLabel={`${forecast.weighIns} of ${forecast.needed} weigh-ins`}
            style={styles.dots}>
            {Array.from({ length: forecast.needed }, (_, i) => (
              <View
                key={i}
                style={[styles.dot, { borderColor: theme.text, backgroundColor: i < forecast.weighIns ? theme.accent : 'transparent' }]}
              />
            ))}
          </View>
          <Body small>Weigh in most mornings. It starts rough and gets steadier over about eight weeks.</Body>
          <Button label="+ Log weight" onPress={go('/log')} />
        </View>
      );
    }
    case 'no_goal':
      return goal.type === 'lose' ? (
        <StatRow label="Goal weight" value="Not set" onPress={go('/settings/goal')} hint="Set one to see when you reach it" last />
      ) : null;
    case 'no_profile':
      return (
        <View style={styles.goal}>
          <Body>Add your height, year born and sex to see the month you reach your goal.</Body>
          <Button label="Finish setting up" onPress={go('/steps/setup')} />
        </View>
      );
    case 'no_steps':
      return <Body small>A few days of steps and the estimate starts.</Body>;
    case 'reached':
      return (
        <View style={styles.goal}>
          <Text style={[styles.kicker, { color: theme.text }]}>{`Your goal · ${goalText}`}</Text>
          <Text accessibilityRole="header" style={[styles.big, { color: theme.text }]}>
            YOU’RE THERE
          </Text>
        </View>
      );
  }
  return <Forecasted forecast={forecast} goalText={goalText} calories={talksCalories(prefs, forecast.model)} />;
}

function Forecasted({ forecast, goalText, calories }: { forecast: Forecast; goalText: string; calories: boolean }) {
  const theme = useTheme();
  const { prefs, unit } = useSteps();
  const { model, estimate, drift, basisKind, floorKcal } = forecast;
  const point = planPoint(prefs, model, floorKcal) ?? nowPoint(model);
  const at = `${basisKind === 'plan' ? 'Your plan' : 'As now'}: ${describePoint(point, model, calories)}`;
  const reaches = estimate.kind === 'reaches' ? estimate : null;
  const month = reaches ? finishMonth(model, reaches.days.mid) : 'Levels off';
  const range = reaches
    ? reaches.days.hi === Infinity
      ? 'Could be later, too.'
      : `Could be ${finishMonth(model, reaches.days.lo)} to ${finishMonth(model, reaches.days.hi)}.`
    : estimate.kind === 'levels_off'
      ? losing(estimate, model)
        ? `Weight levels off near ${aboutWeight(estimate.levelOffKg, unit)} at this.`
        : 'No loss at this.'
      : '';
  const driftText =
    drift === null
      ? null
      : drift.kind === 'reaches'
        ? `How the last 4 weeks went points to ${finishMonth(model, drift.days.mid)}.`
        : drift.kind === 'levels_off'
          ? `How the last 4 weeks went levels off near ${aboutWeight(drift.levelOffKg, unit)}.`
          : null;

  return (
    <View style={styles.goal}>
      <Text style={[styles.kicker, { color: theme.text }]}>{`Your goal · ${goalText}`}</Text>
      <Text accessibilityRole="header" style={[styles.big, { color: reaches ? theme.text : theme.warn }]}>
        {month.toUpperCase()}
      </Text>
      <Text style={[styles.sentence, { color: theme.textSecondary }]}>
        {`${at}. ${range}`}
      </Text>
      {!calories && (
        <Text style={[styles.sentence, styles.bold, { color: theme.text }]}>
          Works without calorie data: what you eat is read from your weigh-ins.
        </Text>
      )}
      {driftText && <Text style={[styles.sentence, styles.bold, { color: theme.warn }]}>{driftText}</Text>}
      <View style={styles.cta}>
        <Button label="See what changes it" onPress={() => router.push('/steps/choices')} />
      </View>
    </View>
  );
}

function WeekRow({ forecast }: { forecast: Forecast }) {
  const { prefs, days, today } = useSteps();
  const week = lastWeek(forecast, prefs, days ?? [], today);
  const value = week ? weekShift(week.netDays) : '';
  return (
    <StatRow
      label="This week"
      value={value}
      tone={week && week.netDays >= 0.5 ? 'warn' : 'accent'}
      onPress={() => router.push('/steps/week')}
      hint="How the last seven days moved the date"
    />
  );
}

function Achievements({ overview }: { overview: StepsOverview }) {
  const { prefs } = useSteps();
  const states = achievementStates(overview.totals, prefs.country, prefs.celebrated);
  const done = states.filter((s) => s.done).length;
  return (
    <StatRow label="Achievements" value={`${done} / ${states.length}`} last onPress={() => router.push('/steps/achievements')} />
  );
}

const styles = StyleSheet.create({
  message: { gap: 6, paddingTop: 12, paddingBottom: 20 },
  wide: { flex: 1 },
  flex: { flex: 1 },
  goal: { gap: 6, paddingTop: 14, paddingBottom: 6 },
  kicker: { fontFamily: Type.bold, fontSize: 13, lineHeight: 18, letterSpacing: 1.3, textTransform: 'uppercase' },
  big: { fontFamily: Type.display, fontSize: 44, lineHeight: 48, letterSpacing: -1.2 },
  sentence: { fontFamily: Type.medium, fontSize: 15, lineHeight: 21 },
  bold: { fontFamily: Type.bold },
  cta: { marginTop: 8 },
  rows: { marginTop: 14 },
  dots: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 6 },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2 },
  question: { borderRadius: 16, padding: 16, gap: 6, marginTop: 14 },
  questionTitle: { fontFamily: Type.display, fontSize: 20, lineHeight: 24 },
  questionBody: { fontFamily: Type.medium, fontSize: 15, lineHeight: 20 },
  questionRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
});
