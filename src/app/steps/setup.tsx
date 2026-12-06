import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Polyline } from 'react-native-svg';

import { Button } from '@/components/button';
import { Segmented } from '@/components/segmented';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, ToneColors, Type } from '@/constants/theme';
import { useSteps } from '@/data/steps-context';
import { MIN_AGE_YEARS, type Sex } from '@/engine/steps';
import { useTheme } from '@/hooks/use-theme';
import { haptic } from '@/lib/haptics';
import { aboutWeight, grouped, spanText, walkTime } from '@/lib/steps-labels';
import { finishAt, finishDays, finishMonth, nowPoint } from '@/lib/steps-plan';

const STEPS = 5;
const MIN_STEPS = 2000;
const MAX_STEPS = 20_000;

/** Turning on "Steps to goal": what it is, about you, calories, Apple Health, daily steps (SPEC §18). */
export default function SetupScreen() {
  const theme = useTheme();
  const steps = useSteps();
  const { prefs, on, set, turnOn, refresh, error, today, goal, unit } = steps;
  const [step, setStep] = useState(0);
  const [height, setHeight] = useState(prefs.heightCm === undefined ? '' : String(prefs.heightCm));
  const [year, setYear] = useState(prefs.birthYear === undefined ? '' : String(prefs.birthYear));
  const [sex, setSex] = useState<Sex | undefined>(prefs.sex);
  const [counts, setCounts] = useState(prefs.countsCalories === true);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [daily, setDaily] = useState<number | null>(prefs.stepPlan ?? null);

  const thisYear = Number(today.slice(0, 4));
  const back = () => (step === 0 ? router.back() : setStep(step - 1));
  const next = () => {
    haptic('tap');
    setProblem(null);
    setStep(step + 1);
  };

  function saveYou() {
    const h = Number(height.replace(/[\s,.]/g, ''));
    const y = Number(year.replace(/[\s,.]/g, ''));
    if (!Number.isInteger(h) || h < 120 || h > 230) return setProblem('Height: a whole number of centimetres, 120 to 230.');
    if (!Number.isInteger(y) || y < thisYear - 110) return setProblem('Year born: four digits, like 1986.');
    if (y > thisYear - MIN_AGE_YEARS) return setProblem('The estimate is for adults.');
    if (!sex) return setProblem('Pick female or male. The resting-burn formula differs.');
    set({ heightCm: h, birthYear: y, sex });
    next();
  }

  async function connect() {
    setBusy(true);
    set({ countsCalories: counts });
    // The choice was only just saved, so it's passed on rather than read back.
    if (on) await refresh(counts);
    else await turnOn(counts);
    setBusy(false);
    next();
  }

  // Once Health has answered, the estimate (if there are enough weigh-ins) shows what each daily goal means.
  const forecast = steps.overview?.forecast.status === 'ok' ? steps.overview.forecast : null;
  const usual = forecast ? Math.round(forecast.model.now.steps / 100) * 100 : null;
  const chosen = daily ?? (usual === null ? 8000 : Math.min(MAX_STEPS, Math.ceil((usual + 1000) / 1000) * 1000));
  const pick = (n: number) => {
    haptic('tick');
    setDaily(Math.max(MIN_STEPS, Math.min(MAX_STEPS, n)));
  };

  function finish() {
    haptic('success');
    set({ stepPlan: chosen, setUp: true, inviteDismissed: true });
    router.replace('/steps');
  }

  let body: ReactNode;
  let actions: ReactNode;
  switch (step) {
    case 0:
      body = (
        <>
          <Title>Walk it off.</Title>
          <View style={styles.list}>
            <Numbered n={1} title="Today">
              Your steps against a daily goal you pick.
            </Numbered>
            <Numbered n={2} title="The month">
              {`When you’d reach ${goal.targetKg === undefined ? 'your goal' : aboutWeight(goal.targetKg, unit)}, worked out from your weigh-ins. No calorie counting needed.`}
            </Numbered>
            <Numbered n={3} title="On the way" last>
              30 achievements, from a first 10,000 to around the Earth. No streaks.
            </Numbered>
          </View>
        </>
      );
      actions = (
        <>
          <Button label="Set it up" onPress={next} />
          <Button variant="plain" label="Not now" onPress={() => router.back()} />
        </>
      );
      break;
    case 1:
      body = (
        <>
          <Title>About you.</Title>
          <Lead>For the burn estimate only. It never leaves the phone.</Lead>
          <Field label="Height, cm" value={height} onChange={setHeight} placeholder="180" />
          <Field label="Year born" value={year} onChange={setYear} placeholder="1986" />
          <Text style={[styles.fieldLabel, { color: theme.text }]}>Sex</Text>
          <Segmented
            options={[
              { value: 'female', label: 'Female' },
              { value: 'male', label: 'Male' },
            ]}
            value={sex ?? ('none' as Sex)}
            onChange={setSex}
            accessibilityLabel="Sex"
          />
          {problem && <Problem>{problem}</Problem>}
        </>
      );
      actions = <Button label="Next" onPress={saveYou} />;
      break;
    case 2:
      body = (
        <>
          <Title>Do you count calories?</Title>
          <View accessibilityRole="radiogroup" accessibilityLabel="Do you count calories?" style={styles.list}>
            <Choice
              selected={!counts}
              title="No, I just eat"
              onPress={() => setCounts(false)}>
              Steps does the work. It reads what you eat from your weigh-ins and talks in “a little less food”, never
              calories.
            </Choice>
            <Choice selected={counts} title="Yes, an app logs my food" onPress={() => setCounts(true)}>
              Like MyFitnessPal, writing to Apple Health. You can set a calorie plan.
            </Choice>
          </View>
          <Note>Stopped logging, or log now and then? Pick No. If logs stop, it switches to your weigh-ins anyway.</Note>
        </>
      );
      actions = <Button label="Next" onPress={next} />;
      break;
    case 3:
      body = (
        <>
          <Title>Apple Health.</Title>
          <Lead>Big Green Arrow reads, and never writes:</Lead>
          <View style={styles.list}>
            <Row label="Steps" value="Read" />
            <Row label="Walking + running distance" value="Read" />
            <Row label="Calories eaten" value={counts ? 'Read' : 'Not asked'} last />
          </View>
          <Note>Nothing leaves the phone. You can change this in the Health app any time.</Note>
          {error && <Problem>{`Apple Health: ${error}`}</Problem>}
        </>
      );
      actions = <Button label={busy ? 'Asking Health…' : 'Continue to Health'} disabled={busy} onPress={connect} />;
      break;
    default: {
      const goalWeight = goal.targetKg === undefined ? 'your goal' : aboutWeight(goal.targetKg, unit);
      let month: string | null = null;
      let sooner: string | null = null;
      if (forecast) {
        const now = nowPoint(forecast.model);
        const days = finishDays(finishAt(forecast.model, forecast.body, forecast.goalKg, { ...now, steps: chosen }));
        const nowDays = finishDays(finishAt(forecast.model, forecast.body, forecast.goalKg, now));
        month = Number.isFinite(days) ? finishMonth(forecast.model, days) : null;
        const diff = nowDays - days;
        if (Number.isFinite(days) && Number.isFinite(nowDays) && Math.abs(diff) >= 4)
          sooner = `${spanText(diff)} ${diff > 0 ? 'sooner' : 'later'} than walking as now`;
      }
      const extra = usual === null ? null : chosen - usual;
      body = (
        <>
          <Title>Your daily steps.</Title>
          <Lead>{usual === null ? 'Pick a goal you can keep most days.' : `You walk about ${grouped(usual)} a day now.`}</Lead>
          <View
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel="Steps a day"
            accessibilityValue={{ text: grouped(chosen) }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(e) => pick(chosen + (e.nativeEvent.actionName === 'increment' ? 500 : -500))}
            style={styles.stepper}>
            <Square label="500 fewer steps a day" text="−" onPress={() => pick(chosen - 500)} />
            <Text style={[styles.big, { color: theme.text }]}>{grouped(chosen)}</Text>
            <Square label="500 more steps a day" text="+" onPress={() => pick(chosen + 500)} />
          </View>
          <View style={styles.chips}>
            {[...(usual === null ? [] : [{ n: usual, label: 'Now' }]), { n: 8000, label: '8k' }, { n: 10_000, label: '10k' }, { n: 12_000, label: '12k' }].map(
              (c) => (
                <Chip key={c.label} label={c.label} selected={chosen === c.n} onPress={() => pick(c.n)} />
              ),
            )}
          </View>
          <View accessibilityLiveRegion="polite" style={[styles.result, { borderColor: theme.text }]}>
            {month ? (
              <>
                <Text style={[styles.resultKicker, { color: theme.textSecondary }]}>{`${goalWeight.toUpperCase()} IN`}</Text>
                <Text style={[styles.resultMonth, { color: theme.text }]}>{month.toUpperCase()}</Text>
                {sooner && <Text style={[styles.resultLine, { color: theme.accent }]}>{sooner}</Text>}
              </>
            ) : (
              <Text style={[styles.resultLine, { color: theme.text }]}>
                {forecast
                  ? 'At this, with food as now, weight levels off before the goal. You can still try more on the map.'
                  : `The month you reach ${goalWeight} shows after about two weeks of weigh-ins.`}
              </Text>
            )}
            {extra !== null && extra > 0 && (
              <Text style={[styles.resultSmall, { color: theme.textSecondary }]}>{`${walkTime(extra)} more walking a day`}</Text>
            )}
          </View>
        </>
      );
      actions = <Button label="Done" onPress={finish} />;
    }
  }

  return (
    <ThemedView style={styles.page}>
      <SafeAreaView edges={['top', 'bottom']} style={styles.safe}>
        <View style={styles.top}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={step === 0 ? 'Close' : 'Back'}
            hitSlop={8}
            onPress={back}
            style={({ pressed }) => [styles.round, { backgroundColor: theme.backgroundElement, opacity: pressed ? 0.6 : 1 }]}>
            <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={theme.text} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
              <Polyline points="15,5 8,12 15,19" />
            </Svg>
          </Pressable>
          <Text style={[styles.count, { color: theme.textSecondary }]}>{`STEP ${step + 1} OF ${STEPS}`}</Text>
        </View>
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={`Step ${step + 1} of ${STEPS}`}
          style={[styles.progress, { backgroundColor: theme.backgroundElement }]}>
          <View style={[styles.progressFill, { width: `${((step + 1) / STEPS) * 100}%`, backgroundColor: theme.accent }]} />
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {body}
        </ScrollView>
        <View style={styles.actions}>{actions}</View>
      </SafeAreaView>
    </ThemedView>
  );
}

function Title({ children }: { children: string }) {
  const theme = useTheme();
  const words = children.slice(0, -1);
  const end = children.slice(-1);
  return (
    <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
      {words.toUpperCase()}
      <Text style={{ color: theme.accent }}>{end}</Text>
    </Text>
  );
}

function Lead({ children }: { children: string }) {
  const theme = useTheme();
  return <Text style={[styles.lead, { color: theme.textSecondary }]}>{children}</Text>;
}

function Note({ children }: { children: string }) {
  const theme = useTheme();
  return <Text style={[styles.note, { color: theme.textSecondary }]}>{children}</Text>;
}

function Problem({ children }: { children: string }) {
  return (
    <Text accessibilityLiveRegion="polite" style={styles.problem}>
      {children}
    </Text>
  );
}

function Numbered({ n, title, children, last = false }: { n: number; title: string; children: string; last?: boolean }) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${title}. ${children}`}
      style={[styles.numbered, { borderTopColor: theme.text }, last && { borderBottomWidth: 2, borderBottomColor: theme.text }]}>
      <Text style={[styles.n, { color: theme.accent }]}>{n}</Text>
      <View style={styles.flex}>
        <Text style={[styles.rowTitle, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.rowBody, { color: theme.textSecondary }]}>{children}</Text>
      </View>
    </View>
  );
}

function Row({ label, value, last = false }: { label: string; value: string; last?: boolean }) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={[styles.row, { borderTopColor: theme.text }, last && { borderBottomWidth: 2, borderBottomColor: theme.text }]}>
      <Text style={[styles.rowTitle, styles.flex, { color: theme.text }]}>{label}</Text>
      <Text style={[styles.rowTitle, { color: value === 'Read' ? theme.accent : theme.textSecondary }]}>{value}</Text>
    </View>
  );
}

function Choice({ selected, title, children, onPress }: { selected: boolean; title: string; children: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${title}. ${children}`}
      onPress={() => {
        haptic('tick');
        onPress();
      }}
      style={[styles.choice, { borderColor: theme.text, backgroundColor: selected ? theme.ink : 'transparent' }]}>
      <View style={[styles.radio, { borderColor: selected ? theme.onInk : theme.text }]}>
        {selected && <View style={[styles.radioDot, { backgroundColor: selected ? theme.onInk : theme.text }]} />}
      </View>
      <View style={styles.flex}>
        <Text style={[styles.rowTitle, { color: selected ? theme.onInk : theme.text }]}>{title}</Text>
        <Text style={[styles.rowBody, { color: selected ? theme.onInk : theme.textSecondary, opacity: selected ? 0.85 : 1 }]}>
          {children}
        </Text>
      </View>
    </Pressable>
  );
}

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder: string }) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: theme.text }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType="number-pad"
        returnKeyType="done"
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel={label}
        style={[styles.input, { color: theme.text, borderColor: theme.text }]}
      />
    </View>
  );
}

function Square({ label, text, onPress }: { label: string; text: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.square, { borderColor: theme.text, opacity: pressed ? 0.6 : 1 }]}>
      <Text style={[styles.squareText, { color: theme.text }]}>{text}</Text>
    </Pressable>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, { borderColor: theme.text, backgroundColor: selected ? theme.ink : 'transparent' }]}>
      <Text style={[styles.chipText, { color: selected ? theme.onInk : theme.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safe: { flex: 1, maxWidth: MaxContentWidth },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 22, paddingTop: 8 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  count: { fontFamily: Type.bold, fontSize: 13, letterSpacing: 1.3 },
  progress: { height: 6, marginHorizontal: 22, marginTop: 12 },
  progressFill: { height: 6 },
  body: { paddingHorizontal: 22, paddingTop: 22, paddingBottom: 24, gap: 12 },
  actions: { paddingHorizontal: 22, paddingBottom: 12, paddingTop: 8, gap: 6 },
  title: { fontFamily: Type.display, fontSize: 40, lineHeight: 42, letterSpacing: -1 },
  lead: { fontFamily: Type.medium, fontSize: 17, lineHeight: 24 },
  note: { fontFamily: Type.medium, fontSize: 14, lineHeight: 20 },
  problem: { fontFamily: Type.semiBold, fontSize: 15, lineHeight: 21, color: ToneColors.red },
  list: { gap: 0, marginTop: 4 },
  numbered: { flexDirection: 'row', gap: 14, borderTopWidth: 2, paddingVertical: 12 },
  n: { fontFamily: Type.display, fontSize: 26, lineHeight: 30, width: 22 },
  flex: { flex: 1 },
  rowTitle: { fontFamily: Type.bold, fontSize: 17, lineHeight: 23 },
  rowBody: { fontFamily: Type.medium, fontSize: 15, lineHeight: 21, marginTop: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 2, paddingVertical: 12 },
  choice: { flexDirection: 'row', gap: 12, borderWidth: 2, borderRadius: 14, padding: 14, marginBottom: 10 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  field: { gap: 6 },
  fieldLabel: { fontFamily: Type.bold, fontSize: 15, lineHeight: 20, marginTop: 4 },
  input: { borderWidth: 2, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 20, fontFamily: Type.bold },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  square: { width: 56, height: 56, borderRadius: 14, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  squareText: { fontFamily: Type.bold, fontSize: 26 },
  big: { flex: 1, textAlign: 'center', fontFamily: Type.display, fontSize: 44, letterSpacing: -1.5 },
  chips: { flexDirection: 'row', gap: 6 },
  chip: { flex: 1, height: 44, borderWidth: 2, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontFamily: Type.bold, fontSize: 15 },
  result: { borderTopWidth: 2, borderBottomWidth: 2, paddingVertical: 14, marginTop: 6, gap: 2 },
  resultKicker: { fontFamily: Type.bold, fontSize: 13, letterSpacing: 1.3 },
  resultMonth: { fontFamily: Type.display, fontSize: 40, lineHeight: 44, letterSpacing: -1 },
  resultLine: { fontFamily: Type.bold, fontSize: 16, lineHeight: 22 },
  resultSmall: { fontFamily: Type.semiBold, fontSize: 14, lineHeight: 20, marginTop: 4 },
});
