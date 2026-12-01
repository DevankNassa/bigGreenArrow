import { Redirect, router, useIsFocused, type Href } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import {
  Body,
  HeroBar,
  HeroLine,
  HeroNumber,
  HeroPage,
  Kicker,
  Lead,
  Plate,
  StatRow,
} from '@/components/steps/parts';
import { HeroColors } from '@/constants/theme';
import { useSteps } from '@/data/steps-context';
import { dayNumber } from '@/engine';
import { achievementStates, losing, planBasis, remaining, type Forecast, type StepsOverview } from '@/engine/steps';
import { useTheme } from '@/hooks/use-theme';
import { aboutSteps, aboutWeight, grouped, moreWeighIns, stepsLeft, timeLeft } from '@/lib/steps-labels';
import { pendingUnlocks } from '@/lib/unlocks';

/** Past this, the estimate still says it is rough. */
const ROUGH_SD_KCAL = 100;

const UNLOCK_DELAY_MS = 600;

/** The total walked, as a number or as plates, and the way to the goal (SPEC §18). */
export default function StepsScreen() {
  const theme = useTheme();
  const { on, overview, prefs, demo, error, loading, refresh, openHealthSettings } = useSteps();
  const focused = useIsFocused();

  const celebrated = prefs.celebrated;
  const unlocks = overview ? pendingUnlocks(overview.totals, prefs.country, celebrated, demo).length : 0;
  useEffect(() => {
    if (!focused || unlocks === 0) return;
    // Once this screen has slid in, so the two transitions don't run into each other.
    const timer = setTimeout(() => router.push('/steps/unlocked'), UNLOCK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [focused, unlocks]);

  if (!on) return <Redirect href="/" />;

  if (!overview) {
    return (
      <HeroPage
        color={theme.heroBlock}
        hero={
          <>
            <Kicker>Steps walked</Kicker>
            <HeroNumber value="–" label="Steps are loading" />
          </>
        }
        actions={error ? <Wide label="Try again" onPress={refresh} /> : undefined}>
        <Body>{error ? `Couldn't read your steps: ${error}` : loading ? 'Reading your steps…' : ''}</Body>
      </HeroPage>
    );
  }

  const { totals, forecast } = overview;
  const states = achievementStates(totals, prefs.country, celebrated);
  const done = states.filter((s) => s.done).length;
  const achievementsLabel = `Achievements ${done} / ${states.length}`;

  // iOS never says a read was denied: no steps at all looks just like that.
  if (!totals.any) {
    return (
      <HeroPage
        color={HeroColors.gray.block}
        hero={
          <>
            <Kicker>Steps walked</Kicker>
            <HeroNumber value="0" />
          </>
        }
        actions={<Wide label="Open Health" onPress={openHealthSettings} />}>
        <View style={styles.message}>
          <Lead>No steps yet, check permissions</Lead>
          <Body>
            Carry your phone for a bit, or allow Big Green Arrow to read Steps in the Health app under Sharing →
            Apps.
          </Body>
        </View>
      </HeroPage>
    );
  }

  const walkedOff = totals.kcal === null ? null : `${grouped(totals.kcal)} calories walked off`;

  if (forecast.status === 'too_little') {
    return (
      <HeroPage
        color={HeroColors.gray.block}
        hero={
          <>
            <Kicker>Steps walked</Kicker>
            <HeroNumber value={grouped(totals.steps)} label={`${grouped(totals.steps)} steps walked`} />
            {walkedOff && <HeroLine>{walkedOff}</HeroLine>}
          </>
        }
        actions={<Wide label="+ Log weight" onPress={() => router.push('/log')} />}>
        <View style={styles.message}>
          <Lead>Learning how you burn</Lead>
          <Body>
            {moreWeighIns(forecast.needed - forecast.weighIns)} and the estimate starts. It is rough at first and
            gets steadier over about eight weeks.
          </Body>
        </View>
        <StatRow label="Weigh-ins" value={`${forecast.weighIns} of ${forecast.needed}`} />
        <StatRow label="Today" value={`${grouped(totals.today)} steps`} />
        <StatRow
          label="Achievements"
          value={`${done} / ${states.length}`}
          last
          onPress={() => router.push('/steps/achievements')}
        />
      </HeroPage>
    );
  }

  const showPlates = prefs.view === 'plates' && overview.plates !== null;
  return (
    <HeroPage
      color={theme.heroBlock}
      hero={showPlates ? <PlatesHero overview={overview} /> : <NumberHero overview={overview} walkedOff={walkedOff} />}
      actions={
        <>
          {overview.plates && <ViewSwitch plates={showPlates} />}
          <View style={styles.wideAction}>
            <Button label={achievementsLabel} onPress={() => router.push('/steps/achievements')} />
          </View>
        </>
      }>
      {showPlates && <PlateGrid overview={overview} />}
      <StatRow label="Today" value={grouped(totals.today)} ruled={showPlates} />
      <StatRow label="This week" value={grouped(totals.week)} />
      <ForecastRows overview={overview} />
    </HeroPage>
  );
}

function Wide({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <View style={styles.wideAction}>
      <Button label={label} onPress={onPress} />
    </View>
  );
}

function ViewSwitch({ plates }: { plates: boolean }) {
  const { set } = useSteps();
  return (
    <View style={styles.switch}>
      <Button
        variant="outline"
        label={plates ? 'Number' : 'Plates'}
        accessibilityHint={plates ? 'Shows the total as one number' : 'Shows a plate for every kilo'}
        onPress={() => set({ view: plates ? 'number' : 'plates' })}
      />
    </View>
  );
}

function NumberHero({ overview, walkedOff }: { overview: StepsOverview; walkedOff: string | null }) {
  const { totals, forecast } = overview;
  const left = forecast.status === 'ok' && forecast.estimate.kind === 'reaches' ? stepsRemaining(forecast) : null;
  return (
    <>
      <Kicker>Steps walked</Kicker>
      <HeroNumber value={grouped(totals.steps)} label={`${grouped(totals.steps)} steps walked`} />
      {walkedOff && <HeroLine>{walkedOff}</HeroLine>}
      {left && forecast.status === 'ok' && (
        <>
          <HeroBar
            fraction={totals.steps / (totals.steps + left.mid)}
            label={`${grouped(totals.steps)} of about ${aboutSteps(totals.steps + left.mid)} steps to your goal`}
          />
          <HeroLine soft>
            of about {aboutSteps(totals.steps + left.mid)} to your goal, {assumes(forecast)}
          </HeroLine>
        </>
      )}
    </>
  );
}

/** What the estimate takes for granted, so a range is never read as a promise. */
function assumes({ basis, basisKind }: Forecast): string {
  const what = `${grouped(Math.round(basis.kcal[1] / 10) * 10)} calories and ${grouped(Math.round(basis.steps / 100) * 100)} steps a day`;
  return basisKind === 'plan' ? `at your plan of ${what}` : `at the ${what} you do now`;
}

function PlatesHero({ overview }: { overview: StepsOverview }) {
  const { totals, plates } = overview;
  if (!plates) return null;
  const filled = plates.filled.toFixed(1);
  return (
    <>
      <Kicker>Kilos walked off</Kicker>
      <HeroNumber value={filled} unit={`/ ${plates.total}`} label={`${filled} of ${plates.total} kilos walked off`} />
      <HeroLine>
        {grouped(totals.steps)} steps{totals.kcal === null ? '' : ` · ${grouped(totals.kcal)} calories`}
      </HeroLine>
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
      <Body small>One plate is one kilo of walking energy, 7,700 calories.</Body>
    </View>
  );
}

function stepsRemaining(f: Forecast) {
  if (f.estimate.kind !== 'reaches') return null;
  const days = remaining(f.estimate.days, f.elapsedDays);
  return { lo: days.lo * f.basis.steps, mid: days.mid * f.basis.steps, hi: days.hi * f.basis.steps };
}

/** Where the goal stands, and the rows that open the map, the path and why it moved. */
function ForecastRows({ overview }: { overview: StepsOverview }) {
  const { unit, goal, prefs, today } = useSteps();
  const { forecast } = overview;
  const go = (href: Href) => () => router.push(href);

  switch (forecast.status) {
    case 'too_little':
      return null;
    case 'no_goal':
      return goal.type === 'lose' ? (
        <StatRow label="Goal weight" value="Not set" onPress={go('/settings/goal')} hint="Set one to see how far it is" />
      ) : null;
    case 'no_profile':
      return (
        <>
          <StatRow label="Estimate" value="Set it up" onPress={go('/settings/labs')} />
          <Body small>Add your height, birth year and sex to see how far your goal is. They are used for nothing else.</Body>
        </>
      );
    case 'no_steps':
      return <Body small>A few days of steps and the estimate starts.</Body>;
    case 'reached':
      return <StatRow label="Left to goal" value="You’re there" />;
  }

  const { estimate, drift, elapsedDays, model } = forecast;
  const walkIn = prefs.walkIn && prefs.walkIn.days - (dayNumber(today) - dayNumber(prefs.walkIn.from));
  return (
    <>
      {estimate.kind === 'reaches' ? (
        <>
          <StatRow label="Left to goal" value={stepsLeft(stepsRemaining(forecast)!)} hint="Opens the time map" onPress={go('/steps/map')} />
          <StatRow label="Time" value={timeLeft(remaining(estimate.days, elapsedDays))} hint="Opens your path" onPress={go('/steps/path')} />
          {drift?.kind === 'levels_off' && (
            <StatRow
              label="At your last 4 weeks"
              value={losing(drift, model) ? `Levels off near ${aboutWeight(drift.levelOffKg, unit)}` : 'No loss'}
              tone="warn"
              onPress={go('/steps/reach')}
            />
          )}
          {drift?.kind === 'reaches' && (
            <StatRow
              label="At your last 4 weeks"
              value={timeLeft(remaining(drift.days, elapsedDays))}
              tone="warn"
              hint="Opens the time map"
              onPress={go('/steps/map')}
            />
          )}
          <StatRow label="Why it moved" onPress={go('/steps/why')} />
        </>
      ) : (
        <>
          <StatRow label="Left to goal" value="Out of reach" tone="warn" hint="Says what would reach it" onPress={go('/steps/reach')} />
          <StatRow label="Time map" onPress={go('/steps/map')} />
          <StatRow label="Your path" onPress={go('/steps/path')} />
        </>
      )}
      {walkIn !== undefined && walkIn > 0 && (
        <StatRow
          label="Walking it in"
          value={`${grouped(planBasis(prefs, model, forecast.floorKcal).steps + 1000)} a day`}
          sub={`${walkIn} days left`}
        />
      )}
      {model.sdKcal > ROUGH_SD_KCAL && (
        <Body small>Rough for now. It gets steadier over about eight weeks of weigh-ins.</Body>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  message: { gap: 6, paddingTop: 12, paddingBottom: 20 },
  wideAction: { flex: 2 },
  switch: { flex: 1 },
  plates: { gap: 12, paddingTop: 12, paddingBottom: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5 },
  plate: { width: '16.666%', aspectRatio: 1, padding: 5 },
});
