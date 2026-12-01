import { Redirect, router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { PaperPage } from '@/components/steps/paper-page';
import { Plate, StatRow } from '@/components/steps/parts';
import { Type } from '@/constants/theme';
import { useSteps } from '@/data/steps-context';
import { achievementStates, sortAchievements } from '@/engine/steps';
import { useTheme } from '@/hooks/use-theme';
import { achievementName, achievementProgress } from '@/lib/steps-labels';

/** All 30, done first, the hidden ones last (SPEC §18). */
export default function AchievementsScreen() {
  const theme = useTheme();
  const { on, overview, prefs } = useSteps();
  if (!on) return <Redirect href="/" />;
  if (!overview) return <Redirect href="/steps" />;

  const states = sortAchievements(achievementStates(overview.totals, prefs.country, prefs.celebrated));
  return (
    <PaperPage title="Achievements" subtitle={`${states.filter((s) => s.done).length} of ${states.length} done`}>
      <View>
        <StatRow label="Planet distances" onPress={() => router.push('/steps/planet')} />
        {states.map((s) => {
          const name = !s.done && s.achievement.hidden ? 'Hidden' : achievementName(s.achievement);
          const line = achievementProgress(s);
          return (
            <View
              key={s.achievement.id}
              accessible
              accessibilityLabel={`${name}. ${line}`}
              style={[styles.row, { borderTopColor: theme.text }]}>
              <Plate size={46} look={s.done ? 'full' : 'off'} />
              <View style={styles.text}>
                <Text style={[styles.name, { color: theme.text }]}>{name}</Text>
                <Text style={[styles.line, { color: theme.textSecondary }]}>{line}</Text>
              </View>
            </View>
          );
        })}
      </View>
    </PaperPage>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, borderTopWidth: 2, paddingVertical: 11 },
  text: { flex: 1 },
  name: { fontFamily: Type.bold, fontSize: 17, lineHeight: 22 },
  line: { fontFamily: Type.medium, fontSize: 14, lineHeight: 19 },
});
