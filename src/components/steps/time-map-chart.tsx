import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, Path, Rect, Text as SvgText } from 'react-native-svg';

import { HeroSoftText, MapBandColors, MapOffColors, Type } from '@/constants/theme';
import type { TimeMap } from '@/engine/steps';
import { grouped } from '@/lib/steps-labels';

const H = 290;
const SAMPLES = 32;

export interface MapPoint {
  kcal: number;
  steps: number;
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

/**
 * Calories eaten a day across, steps a day up. Filled bands are months to the
 * goal, the hatched area is where weight levels off short of it, and the
 * hatched strip on the left is below the calorie floor. Drag anywhere to move
 * the plan.
 */
export function TimeMapChart({
  map,
  weeks,
  plan,
  accessibilityLabel,
  onMove,
  onDragging,
}: {
  map: TimeMap;
  /** The person's weekly averages, oldest first. */
  weeks: readonly MapPoint[];
  plan: MapPoint;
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

  const X = (kcal: number) => ((kcal - k0) / (k1 - k0)) * width;
  const Y = (steps: number) => H - ((steps - s0) / (s1 - s0)) * H;
  // A week off the map's edge sits on it.
  const trail = weeks.map((w) => ({ x: clamp(X(w.kcal), 8, width - 8), y: clamp(Y(w.steps), 8, H - 8) }));
  const moveTo = (x: number, y: number) =>
    onMove({ kcal: k0 + (x / width) * (k1 - k0), steps: s0 + ((H - y) / H) * (s1 - s0) });
  const end = () => {
    setDrag(null);
    onDragging(false);
  };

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
              <Labels map={map} width={width} X={X} Y={Y} trail={trail} />
              <Trail points={trail} />
              <Circle cx={X(plan.kcal)} cy={Y(plan.steps)} r={13} fill="#111111" stroke="#FFFFFF" strokeWidth={3} />
              <Circle cx={X(plan.kcal)} cy={Y(plan.steps)} r={4.5} fill="#22C55E" />
            </Svg>
          </View>
        )}
      </View>
      <View style={styles.axis} aria-hidden>
        <Text style={styles.axisText}>{grouped(k0)} calories a day</Text>
        <Text style={styles.axisText}>{grouped(k1)}</Text>
      </View>
      <Key weeks={weeks.length > 0} />
    </View>
  );
}

/** What the white line and the puck are. */
function Key({ weeks }: { weeks: boolean }) {
  return (
    <View style={styles.key}>
      {weeks && (
        <View style={styles.keyItem} accessible accessibilityLabel="White line with dots: your weeks. The big dot is the latest.">
          <Svg width={46} height={16} viewBox="0 0 46 16">
            <Path d="M4 11L20 7L38 8" stroke="#FFFFFF" strokeWidth={2.5} fill="none" />
            <Circle cx={4} cy={11} r={3.5} fill="#FFFFFF" />
            <Circle cx={20} cy={7} r={3.5} fill="#FFFFFF" />
            <Circle cx={38} cy={8} r={6} fill="#FFFFFF" stroke="#111111" strokeWidth={2} />
          </Svg>
          <Text style={styles.keyText}>your weeks</Text>
        </View>
      )}
      <View style={styles.keyItem} accessible accessibilityLabel="Black puck with a green dot: your plan">
        <Svg width={20} height={20} viewBox="0 0 20 20">
          <Circle cx={10} cy={10} r={8} fill="#111111" stroke="#FFFFFF" strokeWidth={2.5} />
          <Circle cx={10} cy={10} r={3} fill="#22C55E" />
        </Svg>
        <Text style={styles.keyText}>your plan</Text>
      </View>
    </View>
  );
}

type Scale = { map: TimeMap; width: number; X: (kcal: number) => number; Y: (steps: number) => number };

function Bands({ map, width, X, Y }: Scale) {
  const [s0, s1] = map.bounds.steps;
  const floorX = X(map.floorKcal);
  const area = (months: number) => {
    let d = 'M-20 0';
    for (let i = 0; i <= SAMPLES; i++) {
      const s = s1 - (i / SAMPLES) * (s1 - s0);
      d += `L${clamp(X(map.kcalAt(months, s)), -20, width + 20).toFixed(1)} ${Y(s).toFixed(1)}`;
    }
    return `${d}L-20 ${H}Z`;
  };
  return (
    <G>
      <Defs>
        <ClipPath id="map-floor">
          <Rect x={0} y={0} width={floorX} height={H} />
        </ClipPath>
      </Defs>
      <Rect x={0} y={0} width={width} height={H} fill={MapOffColors.fill} />
      <Path d={hatch(width, H, 13, false)} stroke={MapOffColors.hatch} strokeWidth={2} />
      <Path d={area(Infinity)} fill={MapBandColors[5]} />
      {[...map.bands].reverse().map((m, i) => (
        <Path key={m} d={area(m)} fill={MapBandColors[4 - i]} />
      ))}
      <G clipPath="url(#map-floor)">
        <Path d={hatch(floorX, H, 11, true)} stroke="#111111" strokeOpacity={0.45} strokeWidth={2} />
      </G>
    </G>
  );
}

const textStyle = { fontFamily: Type.bold, fontSize: 12, fontWeight: '700' } as const;

/** Half the width of "12 months". */
const HALF = 32;
const DARK = '#111111';

interface Label {
  months: number;
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
  color: string;
  left: number;
}

/** Month labels sit on each band's slow edge, where there is room and they can be read. */
function Labels({ map, width, X, Y, trail }: Scale & { trail: readonly { x: number; y: number }[] }) {
  const [s0, s1] = map.bounds.steps;
  const at = (share: number) => s1 - share * (s1 - s0);
  const edge = (i: number, share: number) => X(map.kcalAt(map.bands[i], at(share)));

  const placed: Label[] = [];
  map.bands.forEach((months, i) => {
    // Start each band a step lower than the last, then look elsewhere.
    for (const share of [0.12 + i * 0.13, 0.2, 0.35, 0.5, 0.65, 0.8, 0.92]) {
      const x = edge(i, share);
      const y = Y(at(share)) + 4;
      // Dark text belongs on the light bands left of the edge, white on the dark ones right of it.
      const dark = i < 3;
      const centered = dark ? x + HALF <= edge(3, share) : x - HALF >= edge(2, share);
      const anchor = centered ? 'middle' : dark ? 'end' : 'start';
      const left = anchor === 'middle' ? x - HALF : anchor === 'end' ? x - 4 - 2 * HALF : x + 4;
      const fits = left > 4 && left + 2 * HALF < width - 4;
      const free = placed.every((p) => Math.abs(p.y - y) > 18 || Math.abs(p.left - left) > 2 * HALF + 10);
      // The corners hold the axis labels.
      const corner = left + 2 * HALF > width - 120 && (y < 34 || y > H - 22);
      if (fits && free && !corner) {
        const textX = anchor === 'middle' ? x : anchor === 'end' ? x - 4 : x + 4;
        placed.push({ months, x: textX, y, anchor, color: dark ? DARK : '#FFFFFF', left });
        return;
      }
    }
  });

  // "You level off" goes wherever the hatched area is wide enough to hold it, off the trail if possible.
  const off = [0.75, 0.66, 0.84, 0.9, 0.57, 0.48, 0.4, 0.3, 0.2]
    .map((share) => ({ x: (Math.max(0, X(map.kcalAt(Infinity, at(share)))) + width) / 2, y: Y(at(share)) }))
    .filter((o) => 2 * (width - o.x) > 124);
  const clear = (o: { x: number; y: number }) =>
    trail.every((p) => Math.abs(p.x - o.x) > 70 || Math.abs(p.y - o.y - 4) > 24) &&
    placed.every((p) => Math.abs(p.left + HALF - o.x) > HALF + 60 || Math.abs(p.y - o.y - 8) > 24);
  const spot = off.find(clear) ?? off[0];

  return (
    <G>
      {placed.map((p) => (
        <SvgText key={p.months} x={p.x} y={p.y} textAnchor={p.anchor} fill={p.color} {...textStyle}>
          {p.months === 1 ? '1 month' : `${p.months} months`}
        </SvgText>
      ))}
      {spot &&
        ['YOU LEVEL OFF', 'SHORT OF GOAL'].map((line, i) => (
          <SvgText key={line} x={spot.x} y={spot.y + i * 16} textAnchor="middle" fill="#FFFFFF" {...textStyle}>
            {line}
          </SvgText>
        ))}
      <SvgText x={width - 8} y={17} textAnchor="end" fill="#FFFFFF" {...textStyle}>
        {`${grouped(s1)} steps a day`}
      </SvgText>
      <SvgText x={width - 8} y={H - 9} textAnchor="end" fill="#FFFFFF" {...textStyle}>
        {`${grouped(s0)} steps`}
      </SvgText>
    </G>
  );
}

function Trail({ points }: { points: readonly { x: number; y: number }[] }) {
  const last = points.length - 1;
  return (
    <G>
      {points.length > 1 && (
        <Path
          d={points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('')}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={2.5}
          strokeLinejoin="round"
        />
      )}
      {points.map((p, i) =>
        i === last ? (
          <Circle key={i} cx={p.x} cy={p.y} r={7} fill="#FFFFFF" stroke="#111111" strokeWidth={2} />
        ) : (
          <Circle key={i} cx={p.x} cy={p.y} r={3.5} fill="#FFFFFF" />
        ),
      )}
    </G>
  );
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
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  axisText: { fontFamily: Type.semiBold, fontSize: 12, lineHeight: 16, color: HeroSoftText },
  key: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 22, rowGap: 4, marginTop: 8 },
  keyItem: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  keyText: { fontFamily: Type.bold, fontSize: 13, lineHeight: 18, color: '#FFFFFF' },
});
