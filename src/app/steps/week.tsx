import { Redirect } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { PaperPage } from '@/components/steps/paper-page';
import { Body, StatRow } from '@/components/steps/parts';
import { Type } from '@/constants/theme';
import { useSteps } from '@/data/steps-context';
import { dayNumber } from '@/engine';
import type { Forecast } from '@/engine/steps';
import { useTheme } from '@/hooks/use-theme';
import { addDays } from '@/lib/dates';
import { grouped, weekShift } from '@/lib/steps-labels';
import { dailyGoal, finishMonth, lastWeek, talksCalories } from '@/lib/steps-plan';

const CHART_H = 150;
const DAY_NAMES = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** The last seven full days against the daily goal, and what they did to the date (SPEC §18). */
export default function WeekScreen() {
  const { on, overview } = useSteps();
  if (!on) return <Redirect href="/" />;
  if (overview?.forecast.status !== 'ok') return <Redirect href="/steps" />;
  return <WeekBody forecast={overview.forecast} />;
}

const roundTo = (n: number, to: number) => Math.round(n / to) * to;

function WeekBody({ forecast }: { forecast: Forecast }) {
  const theme = useTheme();
  const { prefs, days, today } = useSteps();
  const { model, estimate } = forecast;
  const calories = talksCalories(prefs, model);
  const goal = dailyGoal(prefs, model) ?? 0;
  const week = lastWeek(forecast, prefs, days ?? [], today);

  const dates = Array.from({ length: 7 }, (_, i) => addDays(today, i - 7));
  const byDate = new Map((days ?? []).map((d) => [d.date, d.steps]));
  const walked = dates.map((date) => ({ date, steps: byDate.get(date) }));
  const top = Math.max(goal * 1.25, ...walked.map((d) => d.steps ?? 0), 1);
  const total = walked.reduce((sum, d) => sum + (d.steps ?? 0), 0);
  const month = estimate.kind === 'reaches' ? finishMonth(model, estimate.days.mid) : null;

  const net = week?.netDays ?? 0;
  const headline = !week ? 'Nothing to compare yet.' : `${weekShift(net)}.`;
  const shortDays = walked.filter((d) => d.steps !== undefined && d.steps < goal).length;

  return (
    <PaperPage title="This week">
      <Text style={[styles.headline, { color: net >= 0.5 ? theme.warn : theme.accent }]}>
        {headline}
        {month && <Text style={{ color: theme.text }}>{` Still ${month}.`}</Text>}
      </Text>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Steps each day against ${grouped(goal)}: ${walked.map((d) => `${dayName(d.date, true)} ${d.steps === undefined ? 'none' : grouped(d.steps)}`).join(', ')}.`}>
        <View style={[styles.chart, { borderBottomColor: theme.text }]}>
          {goal > 0 && (
            <View style={[styles.goalLine, { bottom: (goal / top) * CHART_H, borderTopColor: theme.text }]} />
          )}
          {walked.map((d) => {
            const met = (d.steps ?? 0) >= goal;
            return (
              <View key={d.date} style={styles.col}>
                <Text style={[styles.colValue, { color: theme.text, backgroundColor: theme.background }]}>{d.steps === undefined ? '–' : short(d.steps)}</Text>
                <View
                  style={{
                    width: '100%',
                    height: Math.max(2, ((d.steps ?? 0) / top) * CHART_H),
                    backgroundColor: met ? theme.accent : theme.textSecondary,
                  }}
                />
              </View>
            );
          })}
        </View>
        <View style={styles.names}>
          {walked.map((d) => (
            <Text key={d.date} style={[styles.name, { color: theme.textSecondary }]}>
              {dayName(d.date)}
            </Text>
          ))}
        </View>
        {goal > 0 && <Text style={[styles.caption, { color: theme.textSecondary }]}>{`Dashed line: your ${grouped(goal)} a day`}</Text>}
      </View>

      {week ? (
        <View>
          {week.steps && (
            <StatRow
              label={`Walked ${grouped(roundTo(total, 100))}`}
              value={weekShift(week.steps.shiftDays)}
              sub={`Goal was ${grouped(goal * 7)}${shortDays > 0 ? `, ${shortDays} short ${shortDays === 1 ? 'day' : 'days'}` : ''}`}
            />
          )}
          {calories && week.food && (
            <StatRow
              label={week.food.over > 0 ? `Ate ${grouped(roundTo(week.food.over, 10))} over plan` : `Ate ${grouped(roundTo(-week.food.over, 10))} under plan`}
              value={weekShift(week.food.shiftDays)}
              sub={`${week.food.days} of 7 days logged`}
            />
          )}
          <StatRow label="Finish date" value={month ?? 'Levels off'} sub={weekShift(net)} last />
        </View>
      ) : (
        <Body>After a few full days of steps this shows how the week moved your date.</Body>
      )}
      <Body small>
        {calories
          ? 'Steps and logged food move the date day by day. Weigh-ins are read once a week, so one heavy morning doesn’t move it.'
          : 'Steps move the date day by day. What you eat shows up in your weigh-ins, which are read once a week, so one heavy morning doesn’t move it.'}
      </Body>
    </PaperPage>
  );
}

/** 9200 → "9.2k". */
function short(steps: number): string {
  return steps >= 1000 ? `${(steps / 1000).toFixed(1)}k` : grouped(steps);
}

function dayName(date: string, long = false): string {
  const weekday = (dayNumber(date) + 4) % 7;
  return long ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][weekday] : DAY_NAMES[weekday];
}

const styles = StyleSheet.create({
  headline: { fontFamily: Type.bold, fontSize: 19, lineHeight: 25 },
  chart: { height: CHART_H + 22, flexDirection: 'row', alignItems: 'flex-end', gap: 8, borderBottomWidth: 2, marginTop: 6 },
  goalLine: { position: 'absolute', left: 0, right: 0, borderTopWidth: 2, borderStyle: 'dashed' },
  col: { flex: 1, alignItems: 'center', gap: 3 },
  colValue: { fontFamily: Type.bold, fontSize: 11, lineHeight: 14, paddingHorizontal: 2 },
  names: { flexDirection: 'row', gap: 8, paddingTop: 5 },
  name: { flex: 1, textAlign: 'center', fontFamily: Type.bold, fontSize: 12 },
  caption: { fontFamily: Type.bold, fontSize: 12, marginTop: 6 },
});
