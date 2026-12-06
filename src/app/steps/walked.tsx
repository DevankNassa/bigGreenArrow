import { Redirect } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { Body, HeroBar, HeroLine, HeroNumber, HeroPage, Kicker, Plate, StatRow } from '@/components/steps/parts';
import { useSteps } from '@/data/steps-context';
import type { StepsOverview } from '@/engine/steps';
import { useTheme } from '@/hooks/use-theme';
import { grouped, kmText } from '@/lib/steps-labels';

/** Everything walked since counting started, as one number or as a plate per kilo (SPEC §18). */
export default function WalkedScreen() {
  const theme = useTheme();
  const { on, overview, prefs, set } = useSteps();
  if (!on) return <Redirect href="/" />;
  if (!overview) return <Redirect href="/steps" />;

  const { totals } = overview;
  const showPlates = prefs.view === 'plates' && overview.plates !== null;
  // Walking energy is shown in calories only to someone who counts them; otherwise as kilos.
  const energy =
    prefs.countsCalories === true && totals.kcal !== null
      ? `${grouped(totals.kcal)} calories walked off`
      : `${totals.kilos.toFixed(1)} kg of walking energy`;

  return (
    <HeroPage
      color={theme.heroBlock}
      title="Walked so far"
      hero={showPlates ? <PlatesHero overview={overview} /> : <NumberHero overview={overview} energy={energy} />}
      actions={
        overview.plates ? (
          <View style={styles.action}>
            <Button
              variant="outline"
              label={showPlates ? 'Show as a number' : 'Show as plates'}
              onPress={() => set({ view: showPlates ? 'number' : 'plates' })}
            />
          </View>
        ) : undefined
      }>
      {showPlates && <PlateGrid overview={overview} />}
      <StatRow label="Today" value={grouped(totals.today)} ruled={showPlates} />
      <StatRow label="Last 7 days" value={grouped(totals.week)} />
      <StatRow label="Distance" value={kmText(totals.km)} />
      <StatRow label="Best day" value={grouped(totals.bestDay)} last />
    </HeroPage>
  );
}

function NumberHero({ overview, energy }: { overview: StepsOverview; energy: string }) {
  const { totals, plates } = overview;
  return (
    <>
      <Kicker>Steps walked</Kicker>
      <HeroNumber value={grouped(totals.steps)} label={`${grouped(totals.steps)} steps walked`} />
      <HeroLine>{energy}</HeroLine>
      {plates && (
        <>
          <HeroBar
            fraction={plates.filled / plates.total}
            label={`${plates.filled.toFixed(1)} of ${plates.total} kilos walked off`}
          />
          <HeroLine soft>{`${plates.filled.toFixed(1)} of the ${plates.total} kilos to your goal, in walking energy`}</HeroLine>
        </>
      )}
    </>
  );
}

function PlatesHero({ overview }: { overview: StepsOverview }) {
  const { totals, plates } = overview;
  if (!plates) return null;
  const filled = plates.filled.toFixed(1);
  return (
    <>
      <Kicker>Kilos walked off</Kicker>
      <HeroNumber value={filled} unit={`/ ${plates.total}`} label={`${filled} of ${plates.total} kilos walked off`} />
      <HeroLine>{`${grouped(totals.steps)} steps`}</HeroLine>
    </>
  );
}

function PlateGrid({ overview }: { overview: StepsOverview }) {
  const { plates } = overview;
  if (!plates) return null;
  const full = Math.floor(plates.filled);
  const part = plates.filled - full;
  return (
    <View style={styles.plates}>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${full} of ${plates.total} kilo plates full${part > 0 ? `, the next ${Math.round(part * 100)} percent` : ''}`}
        style={styles.grid}>
        {Array.from({ length: plates.total }, (_, i) => (
          <View key={i} style={styles.plate}>
            <Plate size="100%" look={i < full ? 'full' : i === full && part > 0 ? 'part' : 'off'} />
          </View>
        ))}
      </View>
      <Body small>One plate is one kilo of walking energy.</Body>
    </View>
  );
}

const styles = StyleSheet.create({
  action: { flex: 1 },
  plates: { gap: 12, paddingTop: 12, paddingBottom: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5 },
  plate: { width: '16.666%', aspectRatio: 1, padding: 5 },
});
