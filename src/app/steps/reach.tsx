import { Redirect, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { Body, HeroHeadline, HeroLine, HeroPage, Kicker, StatRow } from '@/components/steps/parts';
import { ToneColors } from '@/constants/theme';
import { useSteps } from '@/data/steps-context';
import { fromKg } from '@/engine';
import { REACH_MONTHS, losing, reachOptions } from '@/engine/steps';
import { aboutWeight, grouped } from '@/lib/steps-labels';

/** The goal is out of reach at what's eaten and walked: where it levels off, and what would get there (SPEC §18). */
export default function ReachScreen() {
  const { on, overview, unit } = useSteps();
  if (!on) return <Redirect href="/" />;
  const forecast = overview?.forecast;
  if (forecast?.status !== 'ok') return <Redirect href="/steps" />;

  const { estimate, drift, basis, basisKind, model, body, goalKg, floorKcal } = forecast;
  const planFails = estimate.kind === 'levels_off';
  const end = planFails ? estimate : drift?.kind === 'levels_off' ? drift : null;
  if (!end) return <Redirect href="/steps" />;
  const at = planFails ? basis : model.now;
  const byPlan = planFails && basisKind === 'plan';

  const kcal = Math.round(at.kcal[1] / 10) * 10;
  const steps = Math.round(at.steps / 100) * 100;
  const { eat, walk, both } = reachOptions(model, body, goalKg, at, floorKcal);
  const short = fromKg(end.shortKg, unit);
  const down = losing(end, model);
  const ways = [eat, walk].filter(Boolean).length;

  return (
    <HeroPage
      color={ToneColors.amber}
      hero={
        <>
          <Kicker>{byPlan ? 'At your plan' : 'At what you eat now'}</Kicker>
          <View style={styles.headline}>
            <HeroHeadline lines={down ? ['Levels off', `near ${Math.round(fromKg(end.levelOffKg, unit))}`] : ['No loss', 'from here']} />
          </View>
          <HeroLine>
            {!down
              ? 'Weight holds or drifts up at this balance'
              : `${short < 1 ? `Less than 1 ${unit}` : `About ${aboutWeight(end.shortKg, unit)}`} short of your goal`}
          </HeroLine>
        </>
      }
      actions={
        <View style={styles.action}>
          <Button label="Try it on the map" onPress={() => router.push('/steps/map')} />
        </View>
      }>
      <View style={styles.paper}>
        <Body>
          {grouped(kcal)} calories and {grouped(steps)} steps a day {down ? 'reach a balance before you get there' : 'are about what you burn now'}.{' '}
          {ways === 2
            ? `Either of these reaches the goal in about ${REACH_MONTHS} months:`
            : ways === 1
              ? `This reaches the goal in about ${REACH_MONTHS} months:`
              : both
                ? `These two together reach the goal in about ${REACH_MONTHS} months:`
                : `Nothing within safe limits reaches the goal in about ${REACH_MONTHS} months. A nearer goal first may suit you better.`}
        </Body>
        <View>
          {eat && <StatRow label={`Eat ${grouped(eat.less)} less a day`} value={grouped(eat.kcal)} last={!walk} />}
          {walk && <StatRow label={`Walk ${grouped(walk.more)} more a day`} value={grouped(walk.steps)} last />}
          {both && (
            <>
              <StatRow label="Calories a day" value={grouped(both.kcal)} />
              <StatRow label="Steps a day" value={grouped(both.steps)} last />
            </>
          )}
          {ways === 0 && !both && <StatRow label="Goal weight" value={aboutWeight(goalKg, unit)} last onPress={() => router.push('/settings/goal')} />}
        </View>
        <Body small>Never below {grouped(floorKcal)} calories here. Talk to a doctor before going lower.</Body>
      </View>
    </HeroPage>
  );
}

const styles = StyleSheet.create({
  headline: { paddingTop: 4, paddingBottom: 6 },
  action: { flex: 1 },
  paper: { gap: 18, paddingTop: 12 },
});
