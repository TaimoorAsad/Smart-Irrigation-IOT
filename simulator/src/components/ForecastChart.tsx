import { memo } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { NetworkConfig, NodeState } from '../engine/types';

interface ForecastChartProps {
  node: NodeState;
  network: NetworkConfig;
  hourOfDay: number;
}

const AXIS = { fontSize: 10.5, fill: '#76765e', fontFamily: 'Geist Mono Variable, monospace' } as const;

function ForecastChartImpl({ node, network, hourOfDay }: ForecastChartProps) {
  const { lastDecision, profile, history } = node;
  const { prediction } = lastDecision;

  const showRainLine = network.online && node.weather.rainProbability >= 0.45 && node.weather.expectedRainMm > 0.5;

  const data: Array<Record<string, number | string | null>> = [];
  history.slice(-6).forEach((pt, idx, arr) => {
    const isNow = idx === arr.length - 1;
    data.push({
      label: isNow ? 'Now' : pt.label,
      actual: pt.moisture,
      int8Forecast: isNow ? node.sensors.soilMoisture : null,
      rainFused: isNow ? node.sensors.soilMoisture : null,
      linearBaseline: isNow ? node.sensors.soilMoisture : null,
    });
  });
  prediction.horizons.forEach((h, i) => {
    const futureHour = (hourOfDay + h) % 24;
    data.push({
      label: `+${h}h (${String(futureHour).padStart(2, '0')}h)`,
      actual: null,
      int8Forecast: prediction.int8Mlp[i],
      rainFused: showRainLine ? prediction.rainFused[i] : null,
      linearBaseline: prediction.linearBaseline[i],
    });
  });

  const series = showRainLine ? prediction.rainFused : prediction.int8Mlp;
  const breachIdx = series.findIndex((v) => v < profile.targetMin);
  const breachHour = breachIdx >= 0 ? (hourOfDay + prediction.horizons[breachIdx]) % 24 : null;
  const breachLabel = breachIdx >= 0 ? `+${prediction.horizons[breachIdx]}h (${String(breachHour).padStart(2, '0')}h)` : null;

  const headline =
    breachIdx >= 0
      ? `Moisture is predicted to dip below ${profile.targetMin}% by ${String(breachHour).padStart(2, '0')}:00`
      : 'Moisture is forecast to stay in band for the next 6 hours';

  return (
    <section className="card forecast">
      <div className="card-header" style={{ marginBottom: 0, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          <div className="eyebrow">6-hour forecast · {profile.crop}</div>
          <div className="h" style={{ marginTop: 4 }}>
            {headline}
          </div>
        </div>
        <div className="legend">
          <span>
            <i style={{ background: 'var(--ink)' }} />
            Measured
          </span>
          <span>
            <i style={{ background: 'var(--water)' }} />
            INT8 MLP
          </span>
          {showRainLine && (
            <span>
              <i style={{ background: 'var(--teal)' }} />
              With rain
            </span>
          )}
          <span>
            <i style={{ background: 'var(--clay)' }} />
            Linear
          </span>
        </div>
      </div>

      <div className="chart-fill">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 10, right: 30, left: -14, bottom: 0 }}>
            <CartesianGrid stroke="#d8cdb2" strokeDasharray="2 4" vertical={false} />
            <XAxis dataKey="label" tick={AXIS} axisLine={{ stroke: '#cfc4a8' }} tickLine={false} interval="preserveStartEnd" minTickGap={18} />
            <YAxis domain={[15, 65]} tick={AXIS} unit="%" axisLine={false} tickLine={false} />
            <Tooltip
              cursor={{ stroke: '#76765e', strokeDasharray: '3 3' }}
              contentStyle={{
                background: '#1c2218',
                border: 0,
                borderRadius: 10,
                boxShadow: '0 8px 20px -6px rgba(0,0,0,.5)',
                fontSize: 11.5,
                fontFamily: 'Geist Mono Variable, monospace',
              }}
              labelStyle={{ color: '#a9b59a', marginBottom: 4 }}
              itemStyle={{ color: '#f5f0e3', padding: 0 }}
              formatter={(v: number) => `${Number(v).toFixed(1)}%`}
            />
            <ReferenceArea y1={profile.targetMin} y2={profile.targetMax} fill="#c6e04b" fillOpacity={0.28} ifOverflow="hidden" />
            <ReferenceLine y={profile.targetMin} stroke="#5f8f2f" strokeDasharray="4 4" />
            <ReferenceLine x="Now" stroke="#76765e" strokeDasharray="3 4" />
            <Line type="monotone" dataKey="actual" name="Measured %" stroke="#1c2218" strokeWidth={3} dot={{ r: 3, fill: '#1c2218', strokeWidth: 0 }} connectNulls={false} isAnimationActive={false} />
            <Line type="monotone" dataKey="int8Forecast" name="Edge AI (INT8)" stroke="#2c7da3" strokeWidth={3} dot={{ r: 3.5, fill: '#2c7da3', strokeWidth: 0 }} connectNulls={false} isAnimationActive={false} />
            {showRainLine && (
              <Line type="monotone" dataKey="rainFused" name="With rain forecast" stroke="#237a6b" strokeWidth={2.6} strokeDasharray="6 3" dot={false} connectNulls={false} isAnimationActive={false} />
            )}
            <Line type="monotone" dataKey="linearBaseline" name="Linear baseline" stroke="#b9835a" strokeWidth={2.2} strokeDasharray="1 6" strokeLinecap="round" dot={false} connectNulls={false} isAnimationActive={false} />
            {breachLabel && breachIdx >= 0 && (
              <ReferenceDot x={breachLabel} y={series[breachIdx]} r={5} fill="#c4452d" stroke="#f5f0e3" strokeWidth={2} />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

export const ForecastChart = memo(ForecastChartImpl);
