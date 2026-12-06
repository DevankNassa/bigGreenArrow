import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Polyline } from 'react-native-svg';

import { ThemedView } from '@/components/themed-view';
import { HeroSoftText, MaxContentWidth, PlateColors, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Side padding of the Steps screens, as drawn. */
export const GUTTER = 22;

/** A round 44 pt back (or close) button on a colored block. */
export function HeroButton({ label, close = false, onPress = () => router.back() }: { label: string; close?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.round, { opacity: pressed ? 0.6 : 1 }]}>
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round">
        {close ? (
          <>
            <Polyline points="6,6 18,18" />
            <Polyline points="18,6 6,18" />
          </>
        ) : (
          <Polyline points="15,5 8,12 15,19" />
        )}
      </Svg>
    </Pressable>
  );
}

/** A Steps screen: a full-bleed colored block on top, paper below, and actions pinned to the bottom. */
export function HeroPage({
  color,
  title,
  hero,
  actions,
  footer,
  back = true,
  scrollEnabled = true,
  children,
}: {
  color: string;
  /** Beside the back button, small. */
  title?: string;
  hero: ReactNode;
  actions?: ReactNode;
  /** Under the actions, full width, e.g. the tab bar. */
  footer?: ReactNode;
  /** A back button beside the title; off for a screen reached from the tab bar. */
  back?: boolean;
  scrollEnabled?: boolean;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <ThemedView style={styles.page}>
      <ScrollView contentContainerStyle={styles.scroll} bounces={false} scrollEnabled={scrollEnabled}>
        <View style={[styles.hero, { backgroundColor: color, paddingTop: insets.top + 12 }]}>
          <View style={styles.column}>
            <View style={styles.heroTop}>
              {back && <HeroButton label="Back" />}
              {title && (
                <Text accessibilityRole="header" style={[styles.kicker, styles.heroTitle]}>
                  {title}
                </Text>
              )}
            </View>
            {hero}
          </View>
        </View>
        <View style={[styles.paper, styles.column]}>{children}</View>
      </ScrollView>
      {actions && (
        <SafeAreaView edges={footer ? [] : ['bottom']} style={styles.actions}>
          <View style={[styles.actionRow, styles.column]}>{actions}</View>
        </SafeAreaView>
      )}
      {footer}
    </ThemedView>
  );
}

/** Small spaced capitals over a hero's number. */
export function Kicker({ children }: { children: string }) {
  return <Text style={[styles.kicker, styles.kickerTop]}>{children}</Text>;
}

/** The hero's one big number, sized to fit the screen. `unit` follows it smaller. */
export function HeroNumber({ value, unit = '', label }: { value: string; unit?: string; label?: string }) {
  const { width } = useWindowDimensions();
  // Archivo Black: a digit is about 0.66 em wide, a comma or point about 0.32.
  const ems = [...value].reduce((sum, c) => sum + (/[0-9]/.test(c) ? 0.66 : 0.32), 0) + unit.length * 0.3;
  const fontSize = Math.min(76, (Math.min(width, MaxContentWidth) - 2 * GUTTER) / ems);
  return (
    <Text accessibilityRole="header" accessibilityLabel={label} style={[styles.number, { fontSize, lineHeight: fontSize * 1.06 }]}>
      {value}
      {unit !== '' && <Text style={{ fontSize: fontSize * 0.45 }}>{` ${unit}`}</Text>}
    </Text>
  );
}

/** Big capitals in a hero, with the green period. */
export function HeroHeadline({ lines, size = 52, dot = '#FFFFFF' }: { lines: string[]; size?: number; dot?: string }) {
  const { width } = useWindowDimensions();
  const longest = Math.max(...lines.map((l) => l.length)) + 1;
  const fontSize = Math.min(size, (Math.min(width, MaxContentWidth) - 2 * GUTTER) / (longest * 0.74));
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={lines.join(' ')}>
      {lines.map((line, i) => (
        <Text key={i} style={[styles.number, styles.headline, { fontSize, lineHeight: fontSize * 1.02 }]}>
          {line.toUpperCase()}
          {i === lines.length - 1 && <Text style={{ color: dot }}>.</Text>}
        </Text>
      ))}
    </View>
  );
}

export function HeroLine({ children, soft = false }: { children: ReactNode; soft?: boolean }) {
  return <Text style={[styles.heroLine, soft && styles.heroSoft]}>{children}</Text>;
}

/** The thick bar under the total. */
export function HeroBar({ fraction, label }: { fraction: number; label: string }) {
  const pct = Math.max(0.5, Math.min(100, fraction * 100));
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100) }} style={styles.bar}>
      <View style={[styles.barFill, { width: `${pct}%` }]} />
    </View>
  );
}

/** A label and a value between rules. With `onPress` it's green and opens something. */
export function StatRow({
  label,
  value = '',
  sub,
  tone = 'accent',
  ruled = true,
  last = false,
  hint,
  onPress,
}: {
  label: string;
  value?: string;
  /** Smaller, under the value. */
  sub?: string;
  /** Color of a row that opens something, or of the value alone. */
  tone?: 'accent' | 'warn' | 'plain';
  /** A rule above. The first row under a hero has none. */
  ruled?: boolean;
  /** A rule below too. */
  last?: boolean;
  hint?: string;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const toned = tone === 'plain' ? theme.text : theme[tone];
  const color = onPress ? toned : theme.text;
  const font = onPress ? Type.bold : Type.semiBold;
  const row = (
    <>
      <Text style={[styles.rowText, styles.rowLabel, { color, fontFamily: font }]}>{label}</Text>
      <View style={styles.rowRight}>
        <Text style={[styles.rowText, styles.rowValue, { color: onPress ? color : sub ? toned : theme.text, fontFamily: sub ? Type.bold : font }]}>
          {onPress ? `${value} ›`.trim() : value}
        </Text>
        {sub && <Text style={[styles.rowSub, { color: theme.textSecondary }]}>{sub}</Text>}
      </View>
    </>
  );
  const style = [
    styles.row,
    ruled && { borderTopWidth: 2, borderTopColor: theme.text },
    last && { borderBottomWidth: 2, borderBottomColor: theme.text },
  ];
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={[label, value, sub].filter(Boolean).join(', ')} style={style}>
        {row}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, value].filter(Boolean).join(', ')}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [...style, { opacity: pressed ? 0.6 : 1 }]}>
      {row}
    </Pressable>
  );
}

/** Small spaced capitals over a group on paper. */
export function GroupTitle({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.kicker, { color: theme.textSecondary }]}>
      {children}
    </Text>
  );
}

/** A sentence that leads a screen's message. */
export function Lead({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.lead, { color: theme.text }]}>
      {children}
    </Text>
  );
}

/** Body text on paper. */
export function Body({ children, small = false }: { children: ReactNode; small?: boolean }) {
  const theme = useTheme();
  return (
    <Text style={small ? [styles.small, { color: theme.textSecondary }] : [styles.body, { color: theme.text }]}>{children}</Text>
  );
}

/** A weight plate seen from the front. `off` takes the theme's grays. */
export function Plate({ size, look }: { size: number | `${number}%`; look: keyof typeof PlateColors | 'off' }) {
  const theme = useTheme();
  const [rim, face, hub] =
    look === 'off' ? [theme.backgroundSelected, theme.backgroundElement, theme.background] : PlateColors[look];
  return (
    <Svg width={size} height={size} viewBox="0 0 96 96">
      <Circle cx={48} cy={48} r={40} fill={rim} />
      <Circle cx={48} cy={48} r={26} fill={face} />
      <Circle cx={48} cy={48} r={10} fill={hub} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  scroll: { flexGrow: 1, paddingBottom: Spacing.four },
  column: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  hero: {
    paddingHorizontal: GUTTER,
    paddingBottom: 26,
    borderBottomLeftRadius: 36,
    borderBottomRightRadius: 36,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroTitle: { color: HeroSoftText },
  paper: { paddingHorizontal: GUTTER, paddingTop: 10 },
  actions: { paddingHorizontal: GUTTER, paddingTop: Spacing.two, paddingBottom: Spacing.three },
  actionRow: { flexDirection: 'row', gap: 10 },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  kicker: { fontFamily: Type.bold, fontSize: 13, lineHeight: 18, letterSpacing: 1.3, textTransform: 'uppercase' },
  kickerTop: { marginTop: 22, color: '#FFFFFF' },
  number: { fontFamily: Type.display, color: '#FFFFFF', letterSpacing: -2.5, marginTop: 2 },
  headline: { letterSpacing: -1, marginTop: 0 },
  heroLine: { fontFamily: Type.semiBold, fontSize: 17, lineHeight: 23, color: '#FFFFFF' },
  heroSoft: { fontSize: 14, lineHeight: 19, color: HeroSoftText },
  bar: { height: 12, marginTop: 22, marginBottom: 9, backgroundColor: 'rgba(255,255,255,0.22)' },
  barFill: { height: 12, backgroundColor: '#22C55E' },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 14,
    minHeight: 46,
    paddingVertical: 11,
  },
  rowText: { fontSize: 16, lineHeight: 22 },
  rowLabel: { flexShrink: 1 },
  rowRight: { alignItems: 'flex-end', flexShrink: 1 },
  rowValue: { textAlign: 'right' },
  rowSub: { fontFamily: Type.medium, fontSize: 13, lineHeight: 17, textAlign: 'right' },
  lead: { fontFamily: Type.bold, fontSize: 20, lineHeight: 26 },
  body: { fontFamily: Type.medium, fontSize: 17, lineHeight: 24 },
  small: { fontFamily: Type.medium, fontSize: 14, lineHeight: 20 },
});
