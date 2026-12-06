import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { HeroSoftText, MapBandColors, MapOffColors, Type } from '@/constants/theme';
import type { TimeMap } from '@/engine/steps';
import { useTheme } from '@/hooks/use-theme';
import { grouped } from '@/lib/steps-labels';

const H = 320;
const SAMPLES = 32;

export interface MapPoint {
  kcal: number;
  steps: number;
}

/** The words drawn on the map: relative food, or calories for someone who counts them. */
export interface MapWords {
  /** On the dashed line through now, e.g. "FOOD AS NOW". */
  now: string;
  /** Under the floor's line, e.g. "↑ LESS FOOD". */
  less: string;
  /** In the strip above it, e.g. "TOO LITTLE FOOD". */
  floor: string;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Parallel diagonal lines over a box, `gap` apart. */
function hatch(width: number, height: number, gap: number, down: boolean): string {
  let d = '';
  for (let x = -height; x < width; x += gap) {
    d += down ? `M${x} 0L${x + height} ${height}` : `M${x} ${height}L${x + height} 0`;
  }
  return d;
}

/** "<6", "6–9", …, "30+": one name per color, fastest first. */
export function bandNames(bands: readonly number[]): string[] {
  return [`<${bands[0]}`, ...bands.slice(1).map((m, i) => `${bands[i]}–${m}`), `${bands[bands.length - 1]}+`];
}

/**
 * Steps a day across, food up the side: less food is higher. Filled bands are
 * months to the goal, so up and right gets there sooner. The hatched corner is
 * where weight levels off short of the goal, and the strip along the top is
 * below the calorie floor. Drag anywhere to move the plan.
 */
export function TimeMapChart({
  map,
  now,
  plan,
  words,
  accessibilityLabel,
  onMove,
  onDragging,
}: {
  map: TimeMap;
  now: MapPoint;
  plan: MapPoint;
  words: MapWords;
  accessibilityLabel: string;
  onMove: (point: MapPoint) => void;
  /** Lets the page stop scrolling during a drag. */
  onDragging: (dragging: boolean) => void;
}) {
  const [width, setWidth] = useState(0);
  // Where the finger went down, on the page and on the map.
  const [drag, setDrag] = useState<{ pageX: number; pageY: number; x: number; y: number } | null>(null);
  const [k0, k1] = map.bounds.kcal;
  const [s0, s1] = map.bounds.steps;

  const X = (steps: number) => ((steps - s0) / (s1 - s0)) * width;
  const Y = (kcal: number) => ((kcal - k0) / (k1 - k0)) * H;
  const moveTo = (x: number, y: number) =>
    onMove({ steps: s0 + (x / width) * (s1 - s0), kcal: k0 + (y / H) * (k1 - k0) });
  const end = () => {
    setDrag(null);
    onDragging(false);
  };
  const nowX = clamp(X(now.steps), 10, width - 10);
  const nowY = clamp(Y(now.kcal), 10, H - 10);

  return (
    <View>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => {
          const { pageX, pageY, locationX: x, locationY: y } = e.nativeEvent;
          setDrag({ pageX, pageY, x, y });
          onDragging(true);
          moveTo(x, y);
        }}
        onResponderMove={(e) => {
          if (!drag) return;
          moveTo(drag.x + e.nativeEvent.pageX - drag.pageX, drag.y + e.nativeEvent.pageY - drag.pageY);
        }}
        onResponderRelease={end}
        onResponderTerminate={end}
        style={styles.map}>
        {width > 0 && (
          // Touches land on the view around it, so their position is measured from the map's corner.
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width={width} height={H}>
              <Bands map={map} width={width} X={X} Y={Y} />
              <Line x1={0} y1={nowY} x2={width} y2={nowY} stroke="#111111" strokeOpacity={0.6} strokeWidth={1.5} strokeDasharray="3 5" />
              <Labels map={map} width={width} X={X} Y={Y} words={words} nowX={nowX} nowY={nowY} plan={plan} />
              <Circle cx={nowX} cy={nowY} r={8} fill="none" stroke="#FFFFFF" strokeWidth={3} />
              <SvgText
                x={nowX}
                y={nowY > H - 30 ? nowY - 14 : nowY + 22}
                textAnchor="middle"
                fill="#FFFFFF"
                {...smallCaps}>
                NOW
              </SvgText>
              <Circle cx={X(plan.steps)} cy={Y(plan.kcal)} r={13} fill="#111111" stroke="#FFFFFF" strokeWidth={3} />
              <Circle cx={X(plan.steps)} cy={Y(plan.kcal)} r={4.5} fill="#22C55E" />
            </Svg>
          </View>
        )}
      </View>
      <View style={styles.axis} aria-hidden>
        <Text style={styles.axisText}>{grouped(s0)}</Text>
        <Text style={styles.axisText}>{`${grouped(s1)} steps a day →`}</Text>
      </View>
      <Text style={styles.rule}>Up and right gets there sooner.</Text>
    </View>
  );
}

/** The colors under the map, with the names of their months. */
export function MapKey({ map, title }: { map: TimeMap; title: string }) {
  const theme = useTheme();
  const names = [...bandNames(map.bands), 'never'];
  return (
    <View
      accessible
      accessibilityLabel={`${title}: darker green takes longer, from ${names[0]} to ${names[names.length - 2]}. Hatched orange never gets there.`}>
      <Text style={[styles.keyTitle, { color: theme.textSecondary }]}>{title}</Text>
      <View style={styles.key}>
        {names.map((name, i) => (
          <View key={name} style={styles.keyItem}>
            {i < MapBandColors.length ? (
              <View style={[styles.swatch, { backgroundColor: MapBandColors[i] }]} />
            ) : (
              <Svg width="100%" height={10}>
                <Rect x={0} y={0} width="100%" height={10} fill={MapOffColors.fill} />
                <Path d={hatch(60, 10, 6, false)} stroke={MapOffColors.hatch} strokeWidth={2} />
              </Svg>
            )}
            <Text style={[styles.keyText, { color: theme.text }]}>{name}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

type Scale = { map: TimeMap; width: number; X: (steps: number) => number; Y: (kcal: number) => number };

function Bands({ map, width, X, Y }: Scale) {
  const [s0, s1] = map.bounds.steps;
  const floorY = Y(map.floorKcal);
  // From the top edge down to where `months` runs out: everything that gets there in time.
  const area = (months: number) => {
    const y = (s: number) => clamp(Y(map.kcalAt(months, s)), -20, H + 20).toFixed(1);
    let d = `M-20 -20L-20 ${y(s0)}`;
    for (let i = 0; i <= SAMPLES; i++) {
      const s = s0 + (i / SAMPLES) * (s1 - s0);
      d += `L${X(s).toFixed(1)} ${y(s)}`;
    }
    return `${d}L${width + 20} ${y(s1)}L${width + 20} -20Z`;
  };
  return (
    <G>
      <Defs>
        <ClipPath id="map-floor">
          <Rect x={0} y={0} width={width} height={Math.max(0, floorY)} />
        </ClipPath>
      </Defs>
      <Rect x={0} y={0} width={width} height={H} fill={MapOffColors.fill} />
      <Path d={hatch(width, H, 13, false)} stroke={MapOffColors.hatch} strokeWidth={2} />
      <Path d={area(Infinity)} fill={MapBandColors[5]} />
      {[...map.bands].reverse().map((m, i) => (
        <Path key={m} d={area(m)} fill={MapBandColors[4 - i]} />
      ))}
      <G clipPath="url(#map-floor)">
        <Path d={hatch(width, Math.max(0, floorY), 11, true)} stroke="#111111" strokeOpacity={0.5} strokeWidth={2} />
      </G>
      <Line x1={0} y1={floorY} x2={width} y2={floorY} stroke="#111111" strokeWidth={2} />
    </G>
  );
}

const smallCaps = { fontFamily: Type.bold, fontSize: 11, fontWeight: '700', letterSpacing: 0.6 } as const;
const textStyle = { fontFamily: Type.bold, fontSize: 12, fontWeight: '700' } as const;

/** Band names down the right edge, the food words on the left, and "levels off" in its corner. */
function Labels({
  map,
  width,
  X,
  Y,
  words,
  nowX,
  nowY,
  plan,
}: Scale & { words: MapWords; nowX: number; nowY: number; plan: MapPoint }) {
  const [s0, s1] = map.bounds.steps;
  const floorY = Y(map.floorKcal);
  const names = bandNames(map.bands);
  const edges = [...map.bands, Infinity];

  const placed: { x: number; y: number; text: string; dark: boolean }[] = [];
  names.forEach((text, i) => {
    for (const share of [0.93, 0.87, 0.81, 0.75, 0.69, 0.63, 0.57]) {
      const s = s0 + share * (s1 - s0);
      const top = i === 0 ? floorY : Math.max(floorY, Y(map.kcalAt(edges[i - 1], s)));
      const bottom = Math.min(H, Y(map.kcalAt(edges[i], s)));
      if (bottom - top < 17) continue;
      const x = X(s);
      const y = (top + bottom) / 2 + 4;
      if (x < 24 || x > width - 22 || y < floorY + 14 || y > H - 6 || Math.abs(y - 4 - nowY) < 9) continue;
      if (placed.some((p) => Math.abs(p.x - x) < 46 && Math.abs(p.y - y) < 16)) continue;
      // Dark text on the three light greens, white on the rest.
      placed.push({ x, y, text, dark: i < 3 });
      break;
    }
  });

  // "Levels off" in the bottom-left corner, when the hatched area there is tall enough.
  const cornerTop = Y(map.kcalAt(Infinity, s0 + 0.15 * (s1 - s0)));
  const offRoom = H - cornerTop >= 40;
  const floorRoom = floorY >= 18;

  return (
    <G>
      {placed.map((p) => (
        <SvgText key={p.text} x={p.x} y={p.y} textAnchor="middle" fill={p.dark ? DARK : '#FFFFFF'} {...textStyle}>
          {p.text}
        </SvgText>
      ))}
      {floorRoom && (
        <SvgText x={8} y={floorY - 6} fill={DARK} {...smallCaps}>
          {words.floor}
        </SvgText>
      )}
      {nowY - floorY > 40 && (
        <SvgText x={8} y={floorY + 17} fill={DARK} {...smallCaps}>
          {words.less}
        </SvgText>
      )}
      {/* Clear of the ring through now and the puck, when they sit on the same line. */}
      <SvgText x={nowLabelX(words.now, width, nowX, nowY, X(plan.steps), Y(plan.kcal))} y={nowY - 6} fill={DARK} {...smallCaps}>
        {words.now}
      </SvgText>
      {offRoom &&
        ['YOU LEVEL OFF', 'SHORT OF GOAL'].map((line, i) => (
          <SvgText key={line} x={8} y={H - 24 + i * 14} fill="#FFFFFF" {...smallCaps}>
            {line}
          </SvgText>
        ))}
    </G>
  );
}

const DARK = '#111111';

/** Where the "now" words start: at the left edge if nothing on the line is in the way, else just past it. */
function nowLabelX(text: string, width: number, nowX: number, nowY: number, planX: number, planY: number): number {
  const textWidth = text.length * 7.4;
  const marks = [{ left: nowX - 11, right: nowX + 11 }];
  if (Math.abs(planY - nowY) < 24) marks.push({ left: planX - 16, right: planX + 16 });
  if (marks.every((m) => m.left > 8 + textWidth + 4)) return 8;
  const past = Math.max(...marks.map((m) => m.right)) + 6;
  return Math.min(past, width - textWidth - 8);
}

const styles = StyleSheet.create({
  map: {
    height: H,
    marginTop: 12,
    borderRadius: 12,
    overflow: 'hidden',
    // On web a drag would otherwise start selecting text and end itself.
    userSelect: 'none',
  },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  axisText: { fontFamily: Type.semiBold, fontSize: 12, lineHeight: 16, color: HeroSoftText },
  rule: { fontFamily: Type.bold, fontSize: 13, lineHeight: 18, color: '#FFFFFF', marginTop: 6 },
  keyTitle: { fontFamily: Type.bold, fontSize: 13, lineHeight: 18, letterSpacing: 1.3, textTransform: 'uppercase' },
  key: { flexDirection: 'row', gap: 3, marginTop: 6 },
  keyItem: { flex: 1, alignItems: 'stretch', gap: 3 },
  swatch: { height: 10 },
  keyText: { fontFamily: Type.bold, fontSize: 11, lineHeight: 14, textAlign: 'center' },
});
