import { useEffect, type ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { stampStyle, track } from '@/components/plate-scene';
import { GUTTER, Plate } from '@/components/steps/parts';
import { HeroAccent, HeroSoftText, MaxContentWidth, Type } from '@/constants/theme';
import { hapticTimeline, type HapticBeat } from '@/lib/haptics';

const PLATE = 250;
const END = 1500;
/** When the plate lands, then the headline stamps under it. */
const BEATS = { land: 380, line1: 640, line2: 800, rest: 980 } as const;
const HAPTICS: readonly (readonly [number, HapticBeat])[] = [
  [BEATS.land, 'land'],
  [BEATS.line1, 'rigid'],
  [BEATS.line2, 'rigid'],
  [BEATS.rest, 'success'],
];

const drop = Easing.bezierFn(0.55, 0, 1, 0.45);
const settle = Easing.bezierFn(0.2, 0.9, 0.3, 1.2);

/**
 * The unlock moment: the plate stamps down with a heavy tap, the headline
 * stamps under it. With reduced motion everything is simply there, and only
 * the success tap plays. Mount it with a `key` to play it again.
 */
export function UnlockScene({ kicker, lines, text }: { kicker: string; lines: string[]; text: string }) {
  const reduceMotion = useReducedMotion();
  const { width } = useWindowDimensions();
  const clock = useSharedValue(reduceMotion ? END : 0);

  useEffect(() => {
    if (reduceMotion) return hapticTimeline([[300, 'success']]);
    clock.set(withTiming(END, { duration: END, easing: Easing.linear }));
    return hapticTimeline(HAPTICS);
  }, [clock, reduceMotion]);

  const plate = useAnimatedStyle(() => {
    const t = clock.get();
    return {
      opacity: track(t, [[0, 0], [120, 1]]),
      transform: [
        { scale: track(t, [[0, 2.4, drop], [BEATS.land, 0.93, settle], [BEATS.land + 170, 1]]) },
        { rotate: `${track(t, [[0, -24, drop], [BEATS.land, 0]])}deg` },
      ],
    };
  });
  const jolt = useAnimatedStyle(() => ({
    transform: [{ translateY: track(clock.get(), [[BEATS.land, 0], [BEATS.land + 48, 9], [BEATS.land + 280, 0]]) }],
  }));
  const ring = useAnimatedStyle(() => {
    const t = clock.get();
    return {
      opacity: track(t, [[BEATS.land - 1, 0], [BEATS.land, 0.8], [BEATS.land + 420, 0]]),
      transform: [{ scale: track(t, [[BEATS.land, 0.8], [BEATS.land + 420, 1.5]]) }],
    };
  });
  const rest = useAnimatedStyle(() => ({ opacity: track(clock.get(), [[BEATS.rest, 0], [BEATS.rest + 220, 1]]) }));

  const longest = Math.max(...lines.map((l) => l.length)) + 1;
  const fontSize = Math.min(64, (Math.min(width, MaxContentWidth) - 2 * GUTTER) / (longest * 0.74));

  return (
    <Animated.View style={[styles.scene, jolt]}>
      <View style={styles.plate} aria-hidden>
        <Animated.View style={[styles.ring, ring]} />
        <Animated.View style={plate}>
          <Plate size={PLATE} look="shine" />
        </Animated.View>
      </View>
      <View accessible accessibilityRole="header" accessibilityLabel={`${kicker}. ${lines.join(' ')}. ${text}`}>
        <Animated.View style={rest}>
          <Text style={styles.kicker}>{kicker}</Text>
        </Animated.View>
        <View style={styles.lines}>
          {lines.map((line, i) => (
            <Stamp key={i} clock={clock} at={i === 0 ? BEATS.line1 : BEATS.line2}>
              <Text style={[styles.line, { fontSize, lineHeight: fontSize * 0.98 }]}>
                {line.toUpperCase()}
                {i === lines.length - 1 && <Text style={styles.dot}>.</Text>}
              </Text>
            </Stamp>
          ))}
        </View>
        <Animated.View style={rest}>
          <Text style={styles.text}>{text}</Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

function Stamp({ clock, at, children }: { clock: SharedValue<number>; at: number; children: ReactNode }) {
  const style = useAnimatedStyle(() => stampStyle(clock.get(), at));
  return <Animated.View style={[styles.stamp, style]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  scene: { flex: 1, justifyContent: 'center' },
  plate: { alignItems: 'center', justifyContent: 'center', paddingBottom: 36 },
  ring: {
    position: 'absolute',
    top: 0,
    width: PLATE,
    height: PLATE,
    borderRadius: PLATE / 2,
    borderWidth: 6,
    borderColor: HeroAccent,
  },
  kicker: { fontFamily: Type.bold, fontSize: 14, lineHeight: 19, letterSpacing: 1.4, color: '#FFFFFF', textTransform: 'uppercase' },
  lines: { paddingTop: 4, paddingBottom: 8 },
  stamp: { transformOrigin: 'left bottom' },
  line: { fontFamily: Type.display, letterSpacing: -1.3, color: '#FFFFFF' },
  dot: { color: HeroAccent },
  text: { fontFamily: Type.semiBold, fontSize: 17, lineHeight: 23, color: HeroSoftText },
});
