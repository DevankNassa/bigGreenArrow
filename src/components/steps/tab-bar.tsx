import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { MaxContentWidth, Type } from '@/constants/theme';
import { useSteps } from '@/data/steps-context';
import { useTheme } from '@/hooks/use-theme';
import { haptic } from '@/lib/haptics';
import { grouped } from '@/lib/steps-labels';

type Tab = 'arrow' | 'steps';

/**
 * Arrow and Steps along the bottom while "Steps to goal" is on, and while it's
 * offered (then Steps opens the setup). Steps sits on top of Home in the stack
 * without a slide, so switching back is a step back.
 */
export function StepsTabBar({ current }: { current: Tab }) {
  const theme = useTheme();
  const { on, offered, overview } = useSteps();
  if (!on && !offered) return null;

  const today = overview ? grouped(overview.totals.today) : '–';
  const go = (tab: Tab) => {
    if (tab === current) return;
    haptic('tap');
    if (tab === 'steps') router.push(on ? '/steps' : '/steps/setup');
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const item = (tab: Tab, label: string, a11y: string) => {
    const selected = tab === current;
    const color = selected ? theme.text : theme.textSecondary;
    return (
      <Pressable
        key={tab}
        accessibilityRole="tab"
        accessibilityLabel={a11y}
        accessibilityState={{ selected }}
        onPress={() => go(tab)}
        style={({ pressed }) => [styles.item, { opacity: pressed ? 0.6 : 1 }]}>
        <Svg width={24} height={24} viewBox={tab === 'arrow' ? '0 0 100 100' : '0 0 24 24'}>
          {tab === 'arrow' ? (
            <Path d="M36 8h28v42h22L50 92 14 50h22z" fill={selected ? theme.text : 'none'} stroke={color} strokeWidth={selected ? 0 : 7} strokeLinejoin="round" />
          ) : (
            <Path
              d="M7 3c-2 0-3 2.5-3 5.5S5 13 7 13s3-1.5 3-4.5S9 3 7 3zM5 16.5h4v2a2 2 0 0 1-4 0zM17 7c-2 0-3 2.5-3 5.5s1 4.5 3 4.5 3-1.5 3-4.5S19 7 17 7zM15 20h4v.5a2 2 0 0 1-4 0z"
              fill={selected ? theme.text : 'none'}
              stroke={color}
              strokeWidth={2.2}
              strokeLinejoin="round"
            />
          )}
        </Svg>
        <Text style={[styles.label, { color }]}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <SafeAreaView edges={['bottom']} style={[styles.bar, { borderTopColor: theme.text, backgroundColor: theme.background }]}>
      <View accessibilityRole="tablist" style={styles.row}>
        {item('arrow', 'Arrow', 'Arrow')}
        {on ? item('steps', `Steps · ${today}`, `Steps, ${today} today`) : item('steps', 'Steps', 'Steps, set it up')}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bar: { borderTopWidth: 2, paddingTop: 4 },
  row: { flexDirection: 'row', width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingHorizontal: 22 },
  item: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 3 },
  label: { fontFamily: Type.bold, fontSize: 13, lineHeight: 17 },
});
