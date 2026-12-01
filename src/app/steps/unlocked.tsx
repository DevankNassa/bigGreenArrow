import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GUTTER, HeroButton } from '@/components/steps/parts';
import { UnlockScene } from '@/components/steps/unlock-scene';
import { HeroAccent, MaxContentWidth, Spacing, Type } from '@/constants/theme';
import { useSteps } from '@/data/steps-context';
import { achievementStates } from '@/engine/steps';
import { achievementName, twoLines, unlockLine } from '@/lib/steps-labels';
import { markShown, pendingUnlocks } from '@/lib/unlocks';

/** Each newly earned achievement's moment, one after the other, once each (SPEC §18). */
export default function UnlockedScreen() {
  const { on, overview, prefs, demo, set } = useSteps();
  const { celebrated, country } = prefs;
  // Fixed when the screen opens: showing one takes it off the pending list.
  const [queue] = useState(() => (overview ? pendingUnlocks(overview.totals, country, celebrated, demo) : []));
  const [index, setIndex] = useState(0);
  const current = queue[index];
  const id = current?.achievement.id;

  // Recorded as it's shown, so it never plays twice, even if the app is closed on it.
  useEffect(() => {
    if (!id) return;
    if (!demo) markShown(id);
    const shown = queue.slice(0, index + 1).map((s) => s.achievement.id);
    set({ celebrated: [...new Set([...celebrated, ...shown])] }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per achievement shown
  }, [id]);

  if (!on || !overview || !current) return <Redirect href={on ? '/steps' : '/'} />;

  const states = achievementStates(overview.totals, country, celebrated);
  const before = states.filter((s) => s.done).length - queue.length;

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/steps'));
  function close() {
    // Closing skips the rest; they stay on the list, just without their moment.
    for (const s of queue) if (!demo) markShown(s.achievement.id);
    set({ celebrated: [...new Set([...celebrated, ...queue.map((s) => s.achievement.id)])] }).catch(() => undefined);
    leave();
  }

  return (
    <View style={styles.page}>
      <SafeAreaView edges={['top', 'bottom']} style={styles.safeArea}>
        <HeroButton label="Close" close onPress={close} />
        <UnlockScene
          key={id}
          kicker={`Achievement ${before + index + 1} of ${states.length}`}
          lines={twoLines(achievementName(current.achievement))}
          text={unlockLine(current)}
        />
        <Pressable
          accessibilityRole="button"
          onPress={() => (index + 1 < queue.length ? setIndex(index + 1) : leave())}
          style={({ pressed }) => [styles.button, { opacity: pressed ? 0.7 : 1 }]}>
          <Text style={styles.buttonText}>Keep walking</Text>
        </Pressable>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#111111', flexDirection: 'row', justifyContent: 'center' },
  safeArea: {
    flex: 1,
    maxWidth: MaxContentWidth,
    paddingHorizontal: GUTTER,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.three,
    overflow: 'hidden',
  },
  button: { height: 56, borderRadius: 999, backgroundColor: HeroAccent, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: Type.bold, fontSize: 17, color: '#111111' },
});
