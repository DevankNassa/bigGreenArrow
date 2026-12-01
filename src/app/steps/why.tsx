import { Redirect, router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PaperPage } from '@/components/steps/paper-page';
import { Body, GroupTitle, StatRow } from '@/components/steps/parts';
import { ToneColors, Type } from '@/constants/theme';
import { useSteps } from '@/data/steps-context';
import { dayNumber } from '@/engine';
import { WALK_IN_STEPS, weekLedger, type Forecast, type LedgerLine } from '@/engine/steps';
import { useTheme } from '@/hooks/use-theme';
import { haptic } from '@/lib/haptics';
import { dayCount, grouped, roundTogether, shiftText, signedSteps } from '@/lib/steps-labels';

/** Why the estimate moved in the last week, against the plan (SPEC §18). It explains; it adds nothing. */
export default function WhyScreen() {
  const { on, overview } = useSteps();
  if (!on) return <Redirect href="/" />;
  if (overview?.forecast.status !== 'ok') return <Redirect href="/steps" />;
  return <WhyBody forecast={overview.forecast} />;
}

const roundTo = (n: number, to: number) => Math.round(n / to) * to;

/** "Ate 2,000 over plan", "Walked on plan". */
function againstPlan(verb: string, over: number): string {
  const n = roundTo(Math.abs(over), Math.abs(over) >= 1000 ? 100 : 10);
  return n === 0 ? `${verb} on plan` : `${verb} ${grouped(n)} ${over > 0 ? 'over' : 'under'} plan`;
}

function WhyBody({ forecast }: { forecast: Forecast }) {
  const { days, today, prefs, set } = useSteps();
  const { model, body, goalKg, basis } = forecast;
  const ledger = weekLedger({
    days: days ?? [],
    today,
    plan: { kcal: prefs.caloriePlan, steps: prefs.stepPlan },
    model,
    body,
    goalKg,
    basis,
  });

  const missingPlan = prefs.caloriePlan === undefined || prefs.stepPlan === undefined;
  const planRow = missingPlan && (
    <StatRow
      label={prefs.caloriePlan === undefined ? 'Calorie plan a day' : 'Steps plan a day'}
      value="Not set"
      onPress={() => router.push('/settings/labs')}
    />
  );

  if (!ledger) {
    return (
      <PaperPage title="This week">
        <Body>
          {missingPlan
            ? 'Set a plan and this shows how each week moved your finish date.'
            : 'Nothing to compare yet. After a few full days this shows how the week moved your finish date.'}
        </Body>
        {planRow}
      </PaperPage>
    );
  }

  const { food, steps, netDays, walkIn } = ledger;
  const [foodSteps, walkSteps] = roundTogether([food?.shiftSteps ?? 0, steps?.shiftSteps ?? 0]);
  const debt = food && food.over > 0 ? roundTo(food.over, food.over >= 1000 ? 100 : 10) : 0;
  const walkDays = walkIn && { lo: Math.max(1, Math.round(walkIn.lo)), hi: Math.max(1, Math.round(walkIn.hi)) };
  const walking =
    prefs.walkIn !== undefined && dayNumber(today) - dayNumber(prefs.walkIn.from) < prefs.walkIn.days;

  return (
    <PaperPage title="This week" subtitle={`Left to goal: ${signedSteps(foodSteps + walkSteps)} steps`}>
      <View>
        {food && <LedgerRow label={againstPlan('Ate', food.over)} line={food} shiftSteps={foodSteps} />}
        {steps && <LedgerRow label={againstPlan('Walked', steps.over)} line={steps} shiftSteps={walkSteps} />}
        <StatRow label="Finish date" value={shiftText(netDays)} last={!planRow} />
        {planRow}
      </View>
      {food && food.days < 7 && <Body small>{food.days} of the last 7 days have calories logged. The rest aren’t counted.</Body>}
      {!food && prefs.caloriePlan !== undefined && (
        <Body small>No calories logged in the last 7 days, so food isn’t counted.</Body>
      )}

      {debt > 0 && walkDays && (
        <View style={styles.choices} accessibilityRole="radiogroup">
          <GroupTitle>{`The ${grouped(debt)} calories`}</GroupTitle>
          <Choice
            title="Let it ride"
            text="Nothing to do. Back to normal tomorrow."
            selected={!walking}
            onPress={() => set({ walkIn: undefined })}
          />
          <Choice
            title="Walk it in"
            text={`${grouped(WALK_IN_STEPS)} more steps a day, for ${walkDays.lo === walkDays.hi ? dayCount(walkDays.lo) : `${walkDays.lo}–${walkDays.hi} days`}`}
            selected={walking}
            onPress={() => set({ walkIn: { from: today, days: walkDays.hi } })}
          />
        </View>
      )}
      <Body small>
        It never lowers your food plan. One heavy week moves the date by days. This explains a change your weight
        trend already shows; nothing is counted twice.
      </Body>
    </PaperPage>
  );
}

function LedgerRow({ label, line, shiftSteps }: { label: string; line: LedgerLine; shiftSteps: number }) {
  const later = line.shiftDays > 0;
  return (
    <StatRow
      label={label}
      value={`${signedSteps(shiftSteps)} steps`}
      sub={shiftText(line.shiftDays)}
      tone={Math.abs(line.shiftDays) < 0.05 ? 'plain' : later ? 'warn' : 'accent'}
    />
  );
}

function Choice({ title, text, selected, onPress }: { title: string; text: string; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  const color = selected ? '#FFFFFF' : theme.text;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${title}. ${text}`}
      onPress={() => {
        if (!selected) haptic('tap');
        onPress();
      }}
      style={({ pressed }) => [
        styles.choice,
        { borderColor: selected ? ToneColors.big_green : theme.text, opacity: pressed ? 0.8 : 1 },
        selected && { backgroundColor: ToneColors.big_green },
      ]}>
      <Text style={[styles.choiceTitle, { color }]}>{title}</Text>
      <Text style={[styles.choiceText, { color }]}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  choices: { gap: 12, paddingTop: 8 },
  choice: { borderWidth: 2, borderRadius: 14, paddingVertical: 15, paddingHorizontal: 18 },
  choiceTitle: { fontFamily: Type.bold, fontSize: 19, lineHeight: 25 },
  choiceText: { fontFamily: Type.medium, fontSize: 15, lineHeight: 20, marginTop: 2 },
});
