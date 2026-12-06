import { Redirect, router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/button';
import { Segmented } from '@/components/segmented';
import { SettingsPage } from '@/components/settings-page';
import { SettingsGroup, SettingsRow, SettingsSwitch } from '@/components/settings-row';
import { ThemedText } from '@/components/themed-text';
import { Spacing, ToneColors } from '@/constants/theme';
import { useSteps } from '@/data/steps-context';
import {
  COUNTRIES,
  bodyOf,
  calorieFloor,
  CALORIE_FLOOR_KCAL,
  isCountry,
  MIN_AGE_YEARS,
  type CountryCode,
  type Sex,
} from '@/engine/steps';
import { useTheme } from '@/hooks/use-theme';
import { addDays } from '@/lib/dates';
import { foodShort, grouped, shortDate } from '@/lib/steps-labels';

type Field = 'calories' | 'steps' | 'counts' | 'food' | 'height' | 'birthYear' | 'sex' | 'country' | 'start';

const COUNT_OPTIONS = [
  { value: 'no', label: 'No, I just eat' },
  { value: 'yes', label: 'Yes, I log food' },
] as const;

/** As now, 100 less, 200 less, and whatever was chosen on the map. */
function foodOptions(current: number) {
  const values = [...new Set([0, 100, 200, current])].sort((a, b) => a - b);
  return values.map((value) => ({ value, label: foodShort(value) }));
}

const SEX_OPTIONS = [
  { value: 'none', label: 'Not set' },
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
] as const;
const SEX_NAMES: Record<Sex, string> = { female: 'Female', male: 'Male' };

const COUNTRY_OPTIONS = [
  { value: 'none', label: 'Not set' },
  ...Object.entries(COUNTRIES).map(([value, c]) => ({ value: value as CountryCode, label: c.name })),
] as const;

/** Settings → Labs: "Steps to goal" and what it needs to know (SPEC §18). */
export default function LabsScreen() {
  const { available, on, prefs, today, series, error, set, turnOn, turnOff, openHealthSettings } = useSteps();
  const [open, setOpen] = useState<Field | null>(null);
  const [busy, setBusy] = useState(false);

  if (!available) return <Redirect href="/settings" />;

  const startDate = prefs.startDate ?? today;
  const body = bodyOf({ ...prefs, startDate }, today);
  const kg = series[series.length - 1]?.trendKg;
  // Until the person's own floor is known, the higher of the two fixed ones.
  const floor = body && kg !== undefined ? calorieFloor(kg, body) : CALORIE_FLOOR_KCAL[prefs.sex ?? 'male'];
  const year = Number(today.slice(0, 4));

  const counts = prefs.countsCalories === true;
  const toggle = (field: Field) => setOpen(open === field ? null : field);
  const save = (patch: Parameters<typeof set>[0]) => {
    setOpen(null);
    set(patch);
  };
  const setStart = (days: number) => {
    const next = addDays(startDate, days);
    set({ startDate: next > today ? today : next });
  };

  return (
    <SettingsPage title="Labs">
      <View style={styles.section}>
        <ThemedText themeColor="textSecondary">Optional. Off until you turn it on.</ThemedText>
        <SettingsGroup title="Steps">
          <SettingsSwitch
            label="Steps to goal"
            value={on}
            onChange={async (next) => {
              if (busy) return;
              setBusy(true);
              // The first time, the setup asks what it needs and then asks Health.
              if (next && !prefs.setUp) router.push('/steps/setup');
              else await (next ? turnOn() : turnOff());
              setBusy(false);
            }}
          />
        </SettingsGroup>
        <ThemedText type="small" themeColor="textSecondary">
          {`Reads your steps and walking distance from Apple Health${counts ? ', and calories eaten' : ''}. Nothing leaves the phone.`}
        </ThemedText>
        {error && <ThemedText type="small" style={styles.error}>{`Apple Health: ${error}`}</ThemedText>}
      </View>

      {on && (
        <>
          <View style={styles.section}>
            <SettingsGroup title="Your plan">
              <SettingsRow
                label="Steps a day"
                value={prefs.stepPlan === undefined ? 'As now' : grouped(prefs.stepPlan)}
                onPress={() => toggle('steps')}
              />
              {open === 'steps' && (
                <NumberEditor
                  label="Steps a day"
                  initial={prefs.stepPlan}
                  min={500}
                  max={40_000}
                  onSave={(stepPlan) => save({ stepPlan })}
                />
              )}
              <SettingsRow label="Count calories" value={counts ? 'Yes, an app logs my food' : 'No, I just eat'} onPress={() => toggle('counts')} />
              {open === 'counts' && (
                <Editor>
                  <Segmented
                    options={COUNT_OPTIONS}
                    value={counts ? 'yes' : 'no'}
                    onChange={(v) => {
                      setOpen(null);
                      set({ countsCalories: v === 'yes' });
                      // Calories eaten need their own Health permission.
                      if (v === 'yes') turnOn(true);
                    }}
                    accessibilityLabel="Count calories"
                  />
                </Editor>
              )}
              {counts ? (
                <>
                  <SettingsRow
                    label="Calorie plan a day"
                    value={prefs.caloriePlan === undefined ? 'Not set' : grouped(prefs.caloriePlan)}
                    onPress={() => toggle('calories')}
                  />
                  {open === 'calories' && (
                    <NumberEditor
                      label="Calories a day"
                      initial={prefs.caloriePlan}
                      min={floor}
                      max={5000}
                      tooLow={`The lowest plan here is ${grouped(floor)} calories. Talk to a doctor before going lower.`}
                      onSave={(caloriePlan) => save({ caloriePlan })}
                    />
                  )}
                </>
              ) : (
                <>
                  <SettingsRow label="Food" value={foodShort(prefs.foodLess ?? 0)} onPress={() => toggle('food')} />
                  {open === 'food' && (
                    <Editor>
                      <Segmented
                        options={foodOptions(prefs.foodLess ?? 0)}
                        value={prefs.foodLess ?? 0}
                        onChange={(foodLess) => save({ foodLess })}
                        accessibilityLabel="Food a day"
                      />
                    </Editor>
                  )}
                </>
              )}
            </SettingsGroup>
            <ThemedText type="small" themeColor="textSecondary">
              {counts
                ? 'Calories eaten are read from Apple Health. If the logs stop, the estimate reads what you eat from your weigh-ins instead.'
                : 'Nothing to log. What you eat is read from your weigh-ins, and food is planned against that: 100 less is about a spoon of oil a day.'}
            </ThemedText>
          </View>

          <View style={styles.section}>
            <SettingsGroup title="About you">
              <SettingsRow
                label="Height"
                value={prefs.heightCm === undefined ? 'Not set' : `${prefs.heightCm} cm`}
                onPress={() => toggle('height')}
              />
              {open === 'height' && (
                <NumberEditor
                  label="Height in cm"
                  initial={prefs.heightCm}
                  min={120}
                  max={230}
                  onSave={(heightCm) => save({ heightCm })}
                />
              )}
              <SettingsRow
                label="Year born"
                value={prefs.birthYear === undefined ? 'Not set' : String(prefs.birthYear)}
                onPress={() => toggle('birthYear')}
              />
              {open === 'birthYear' && (
                <NumberEditor
                  label="Year born"
                  initial={prefs.birthYear}
                  min={year - 110}
                  max={year - MIN_AGE_YEARS}
                  tooHigh="The calorie estimate is for adults."
                  onSave={(birthYear) => save({ birthYear })}
                />
              )}
              <SettingsRow label="Sex" value={prefs.sex ? SEX_NAMES[prefs.sex] : 'Not set'} onPress={() => toggle('sex')} />
              {open === 'sex' && (
                <Editor>
                  <Segmented
                    options={SEX_OPTIONS}
                    value={prefs.sex ?? 'none'}
                    onChange={(v) => save({ sex: v === 'none' ? undefined : v })}
                    accessibilityLabel="Sex"
                  />
                </Editor>
              )}
              <SettingsRow
                label="Your country"
                value={isCountry(prefs.country) ? COUNTRIES[prefs.country].name : 'Not set'}
                onPress={() => toggle('country')}
              />
              {open === 'country' && (
                <Editor>
                  <Segmented
                    options={COUNTRY_OPTIONS}
                    value={isCountry(prefs.country) ? prefs.country : 'none'}
                    onChange={(v) => save({ country: v === 'none' ? undefined : v })}
                    accessibilityLabel="Your country"
                  />
                </Editor>
              )}
            </SettingsGroup>
            <ThemedText type="small" themeColor="textSecondary">
              Height, year and sex are used only for the burn estimate. Your country is for one Planet distance.
            </ThemedText>
          </View>

          <View style={styles.section}>
            <SettingsGroup title="More">
              <SettingsRow label="Count steps from" value={shortDate(startDate)} onPress={() => toggle('start')} />
              {open === 'start' && (
                <Editor>
                  <View style={styles.dateButtons}>
                    {[-30, -1, 1, 30].map((n) => (
                      <Button
                        key={n}
                        compact
                        variant="secondary"
                        label={`${n > 0 ? '+' : '−'}${Math.abs(n)}`}
                        accessibilityLabel={`${Math.abs(n)} day${Math.abs(n) === 1 ? '' : 's'} ${n > 0 ? 'later' : 'earlier'}`}
                        disabled={n > 0 && startDate >= today}
                        onPress={() => setStart(n)}
                      />
                    ))}
                  </View>
                  <ThemedText type="small" themeColor="textSecondary">
                    Days earlier or later.
                  </ThemedText>
                </Editor>
              )}
              <SettingsRow label="Apple Health access" hint="Opens Apple Health" onPress={openHealthSettings} />
              <SettingsRow label="Run setup again" onPress={() => router.push('/steps/setup')} />
            </SettingsGroup>
            <ThemedText type="small" themeColor="textSecondary">
              A rough guide, not medical advice.
            </ThemedText>
          </View>
        </>
      )}
    </SettingsPage>
  );
}

function Editor({ children }: { children: ReactNode }) {
  return <View style={styles.editor}>{children}</View>;
}

/** A whole number typed in place, checked when saved. */
function NumberEditor({
  label,
  initial,
  min,
  max,
  tooLow = `At least ${min}.`,
  tooHigh = `At most ${max}.`,
  onSave,
}: {
  label: string;
  initial: number | undefined;
  min: number;
  max: number;
  tooLow?: string;
  tooHigh?: string;
  onSave: (value: number) => void;
}) {
  const theme = useTheme();
  const [text, setText] = useState(initial === undefined ? '' : String(initial));
  const [error, setError] = useState<string | null>(null);

  function submit() {
    const value = Number(text.replace(/[\s,.]/g, ''));
    if (text.trim() === '' || !Number.isInteger(value)) return setError('Enter a whole number.');
    if (value < min) return setError(tooLow);
    if (value > max) return setError(tooHigh);
    onSave(value);
  }

  return (
    <Editor>
      <View style={styles.numberRow}>
        <TextInput
          autoFocus
          value={text}
          onChangeText={(t) => {
            setText(t);
            setError(null);
          }}
          onSubmitEditing={submit}
          keyboardType="number-pad"
          returnKeyType="done"
          selectTextOnFocus
          accessibilityLabel={label}
          style={[styles.input, { color: theme.text, borderColor: error ? ToneColors.red : theme.text }]}
        />
        <Button label="Save" onPress={submit} />
      </View>
      {error && (
        <ThemedText type="small" style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </ThemedText>
      )}
    </Editor>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two },
  editor: { gap: Spacing.two, paddingBottom: Spacing.three },
  numberRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  input: {
    flex: 1,
    minWidth: 0,
    borderWidth: 2,
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: 12,
    fontSize: 18,
  },
  dateButtons: { flexDirection: 'row', gap: Spacing.two },
  error: { color: ToneColors.red },
});
