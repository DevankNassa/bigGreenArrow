import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GUTTER } from '@/components/steps/parts';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** A Steps screen without a colored block: the app's page header, then rows. */
export function PaperPage({ back = 'Steps', title, subtitle, children }: { back?: string; title: string; subtitle?: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <ThemedView style={styles.page}>
      <SafeAreaView edges={['top', 'bottom']} style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.body}>
          <ScreenHeader back={back} title={title} />
          {subtitle && <Text style={[styles.subtitle, { color: theme.textSecondary }]}>{subtitle}</Text>}
          {children}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth },
  body: { paddingHorizontal: GUTTER, paddingTop: Spacing.three, paddingBottom: Spacing.five, gap: 14 },
  subtitle: { fontFamily: Type.semiBold, fontSize: 17, lineHeight: 23, marginTop: -6 },
});
