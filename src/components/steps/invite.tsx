import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { MaxContentWidth, Spacing, Type } from '@/constants/theme';
import { useSteps } from '@/data/steps-context';
import type { WeightUnit } from '@/engine';
import { useTheme } from '@/hooks/use-theme';
import { aboutWeight } from '@/lib/steps-labels';

/** "Steps to goal" offered on Home while it's off. "Not now" puts it away for good. */
export function StepsInvite({ goalKg, unit }: { goalKg?: number; unit: WeightUnit }) {
  const theme = useTheme();
  const { set } = useSteps();
  const goal = goalKg === undefined ? 'your goal' : aboutWeight(goalKg, unit);
  return (
    <View
      accessibilityRole="summary"
      accessibilityLabel="New in Labs"
      style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
      <View style={styles.kicker}>
        <Text style={[styles.badge, { backgroundColor: theme.ink, color: theme.onInk }]}>NEW</Text>
        <Text style={[styles.kickerText, { color: theme.text }]}>IN LABS</Text>
      </View>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
        Walk it off, and see when.
      </Text>
      <Text style={[styles.body, { color: theme.textSecondary }]}>
        {`Your steps from Apple Health, turned into the month you reach ${goal}. No calorie counting needed.`}
      </Text>
      <View style={styles.actions}>
        <View style={styles.primary}>
          <Button label="Try Steps" onPress={() => router.push('/steps/setup')} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Not now"
          accessibilityHint="Hides this for good. Steps stays in Settings, Labs."
          onPress={() => set({ inviteDismissed: true })}
          style={({ pressed }) => [styles.later, { opacity: pressed ? 0.6 : 1 }]}>
          <Text style={[styles.laterText, { color: theme.text }]}>Not now</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: Spacing.four,
    marginTop: Spacing.three,
    padding: 16,
    borderRadius: 16,
    gap: 6,
    maxWidth: MaxContentWidth,
    alignSelf: 'stretch',
  },
  kicker: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { fontFamily: Type.bold, fontSize: 12, letterSpacing: 1, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' },
  kickerText: { fontFamily: Type.bold, fontSize: 12, letterSpacing: 1.2 },
  title: { fontFamily: Type.display, fontSize: 20, lineHeight: 24, marginTop: 2 },
  body: { fontFamily: Type.medium, fontSize: 15, lineHeight: 20 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  primary: { flex: 1 },
  later: { minHeight: 48, paddingHorizontal: 16, justifyContent: 'center' },
  laterText: { fontFamily: Type.bold, fontSize: 16 },
});
