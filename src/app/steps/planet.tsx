import { Redirect } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { PaperPage } from '@/components/steps/paper-page';
import { ToneColors, Type } from '@/constants/theme';
import { useSteps } from '@/data/steps-context';
import { PLANET, planetKm } from '@/engine/steps';
import { useTheme } from '@/hooks/use-theme';
import { kmText, planetKmText, planetNames } from '@/lib/steps-labels';

/** Real distances, and how much of each has been walked (SPEC §18). */
export default function PlanetScreen() {
  const theme = useTheme();
  const { on, overview, prefs } = useSteps();
  if (!on) return <Redirect href="/" />;
  if (!overview) return <Redirect href="/steps" />;
  const walked = overview.totals.km;

  return (
    <PaperPage back="Achievements" title="Planet" subtitle={`${kmText(walked)} walked`}>
      <View>
        {PLANET.map((p) => {
          const km = planetKm(p, prefs.country);
          const share = km === null ? 0 : Math.min(1, walked / km);
          const done = share >= 1;
          const progress = done ? 'Done' : km === null ? '–' : `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`;
          const sub = planetKmText(p.id, km, prefs.country);
          return (
            <View
              key={p.id}
              accessible
              accessibilityLabel={`${planetNames[p.id]}, ${sub}, ${progress === '–' ? 'not set' : progress}`}
              style={[styles.row, { borderTopColor: theme.text }]}>
              <View style={styles.text}>
                <Text style={[styles.name, { color: done ? theme.accent : theme.text }]}>{planetNames[p.id]}</Text>
                <Text style={[styles.km, { color: theme.textSecondary }]}>{sub}</Text>
              </View>
              <View style={styles.progress}>
                <Text style={[styles.percent, { color: theme.text }]}>{progress}</Text>
                <View style={[styles.bar, { backgroundColor: theme.backgroundSelected }]}>
                  {km !== null && <View style={[styles.fill, { width: `${Math.max(1.5, share * 100)}%` }]} />}
                </View>
              </View>
            </View>
          );
        })}
      </View>
    </PaperPage>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, borderTopWidth: 2, paddingVertical: 9 },
  text: { flex: 1 },
  name: { fontFamily: Type.bold, fontSize: 16, lineHeight: 21 },
  km: { fontFamily: Type.medium, fontSize: 13, lineHeight: 17 },
  progress: { width: 96 },
  percent: { fontFamily: Type.bold, fontSize: 13, lineHeight: 17, textAlign: 'right' },
  bar: { height: 7, borderRadius: 4, marginTop: 5, overflow: 'hidden' },
  fill: { height: 7, backgroundColor: ToneColors.big_green },
});
