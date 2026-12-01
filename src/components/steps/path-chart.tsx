import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Text as SvgText } from 'react-native-svg';

import { HeroAccent, Type } from '@/constants/theme';
import { fromKg, type WeightUnit } from '@/engine';
import type { Range } from '@/engine/steps';
import { gridValues } from '@/lib/history-chart';

const H = 230;
const LEFT = 30;
const TOP = 10;
const BOTTOM = 206;
const SAMPLES = 36;

const label = { fontFamily: Type.semiBold, fontSize: 12, fontWeight: '600' } as const;

/**
 * The trend so far in white, then the estimated path as a green cone down to
 * the goal line. Drag across to read any day.
 */
export function PathChart({
  past,
  kgAt,
  goalKg,
  horizon,
  finishDay,
  day,
  unit,
  accessibilityLabel,
  onScrub,
  onDragging,
}: {
  /** Days before today are negative. */
  past: readonly { day: number; kg: number }[];
  kgAt: (day: number) => Range;
  goalKg: number;
  /** Last day drawn. */
  horizon: number;
  /** Null when the goal isn't reached. */
  finishDay: number | null;
  /** The day being read. */
  day: number;
  unit: WeightUnit;
  accessibilityLabel: string;
  onScrub: (day: number) => void;
  onDragging: (dragging: boolean) => void;
}) {
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<{ pageX: number; x: number } | null>(null);
  const first = past.length > 0 ? Math.min(0, past[0].day) : 0;
  const right = width - 4;

  const v = (kg: number) => fromKg(kg, unit);
  const ends = kgAt(horizon);
  const top = Math.max(...past.map((p) => p.kg), kgAt(0).hi);
  const bottom = Math.min(goalKg, ends.lo);
  const pad = Math.max(0.6, (top - bottom) * 0.06);
  const [hi, lo] = [v(top + pad), v(bottom - pad)];

  const X = (d: number) => LEFT + ((d - first) / (horizon - first)) * (right - LEFT);
  const Y = (kg: number) => TOP + ((hi - v(kg)) / (hi - lo)) * (BOTTOM - TOP);
  const dayAt = (x: number) => first + ((x - LEFT) / (right - LEFT)) * (horizon - first);

  const days = Array.from({ length: SAMPLES }, (_, i) => (i / (SAMPLES - 1)) * horizon);
  const line = (pick: (r: Range) => number) => days.map((d) => `${X(d).toFixed(1)} ${Y(pick(kgAt(d))).toFixed(1)}`);
  const cone = `M${line((r) => r.lo).join('L')}L${line((r) => r.hi).reverse().join('L')}Z`;
  const grid = gridValues(lo, hi).filter((g) => Math.abs(g - v(goalKg)) > (hi - lo) * 0.06);
  const yOf = (value: number) => TOP + ((hi - value) / (hi - lo)) * (BOTTOM - TOP);
  const goalY = Y(goalKg);
  const months = Math.round(horizon / 30.4);
  const ticks: [number, string][] =
    months >= 2
      ? [
          [Math.round(months / 2) * 30.4, `${Math.round(months / 2)} mo`],
          [horizon, `${months} mo`],
        ]
      : [[horizon, `${Math.round(horizon / 7)} weeks`]];

  const end = () => {
    setDrag(null);
    onDragging(false);
  };
  const step = Math.max(1, Math.round(horizon / 20));

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onScrub(day + (e.nativeEvent.actionName === 'increment' ? step : -step))}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        const { pageX, locationX: x } = e.nativeEvent;
        setDrag({ pageX, x });
        onDragging(true);
        onScrub(dayAt(x));
      }}
      onResponderMove={(e) => {
        if (drag) onScrub(dayAt(drag.x + e.nativeEvent.pageX - drag.pageX));
      }}
      onResponderRelease={end}
      onResponderTerminate={end}
      style={styles.chart}>
      {width > 0 && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width={width} height={H}>
            <G>
              {grid.map((g) => (
                <G key={g}>
                  <Line x1={LEFT} x2={right} y1={yOf(g)} y2={yOf(g)} stroke="#333333" />
                  <SvgText x={LEFT - 4} y={yOf(g) + 4} textAnchor="end" fill="#B8B2A6" {...label}>
                    {g}
                  </SvgText>
                </G>
              ))}
              <SvgText x={LEFT - 4} y={goalY + 4} textAnchor="end" fill={HeroAccent} {...label}>
                {Math.round(v(goalKg))}
              </SvgText>
              <Line x1={LEFT} x2={right} y1={goalY} y2={goalY} stroke={HeroAccent} strokeWidth={2} strokeDasharray="5 4" />
            </G>
            <Path d={cone} fill={HeroAccent} fillOpacity={0.24} />
            <Path d={`M${line((r) => r.mid).join('L')}`} fill="none" stroke={HeroAccent} strokeWidth={3} />
            {past.length > 1 && (
              <Path
                d={`M${past.map((p) => `${X(p.day).toFixed(1)} ${Y(p.kg).toFixed(1)}`).join('L')}`}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={3}
                strokeLinejoin="round"
              />
            )}
            <Line x1={X(day)} x2={X(day)} y1={TOP} y2={BOTTOM} stroke="#FFFFFF" strokeOpacity={0.65} />
            <Circle cx={X(day)} cy={Y(kgAt(day).mid)} r={6} fill="#FFFFFF" />
            {finishDay !== null && finishDay <= horizon && (
              <Circle cx={X(finishDay)} cy={goalY} r={6} fill={HeroAccent} stroke="#111111" strokeWidth={2} />
            )}
            <SvgText x={X(0)} y={H - 6} textAnchor="middle" fill="#B8B2A6" {...label}>
              today
            </SvgText>
            {ticks.map(([d, text]) => (
              <SvgText key={text} x={d === horizon ? right : X(d)} y={H - 6} textAnchor={d === horizon ? 'end' : 'middle'} fill="#B8B2A6" {...label}>
                {text}
              </SvgText>
            ))}
          </Svg>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // On web a drag would otherwise start selecting text and end itself.
  chart: { height: H, marginTop: 10, userSelect: 'none' },
});
