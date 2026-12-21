import {
  AlertTriangle,
  BatteryCharging,
  CheckCircle2,
  CloudRain,
  Droplets,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ControlPlotState, NetworkConfig, NodeState } from '../engine/types';

interface ForecastAndDecisionProps {
  node: NodeState;
  controlPlot: ControlPlotState;
  network: NetworkConfig;
  hourOfDay: number;
}

export function ForecastAndDecision({
  node,
  controlPlot,
  network,
  hourOfDay,
}: ForecastAndDecisionProps) {
  const { lastDecision, profile, power, history } = node;
  const { prediction } = lastDecision;

  const chartData: Array<Record<string, number | string | null>> = [];

  history.slice(-6).forEach((pt, idx, arr) => {
    const isNow = idx === arr.length - 1;
    chartData.push({
      label: isNow ? 'Now' : pt.label,
      actual: pt.moisture,
      int8Forecast: isNow ? node.sensors.soilMoisture : null,
      rainFused: isNow ? node.sensors.soilMoisture : null,
      linearBaseline: isNow ? node.sensors.soilMoisture : null,
    });
  });

  const showRainLine =
    network.online && node.weather.rainProbability >= 0.45 && node.weather.expectedRainMm > 0.5;

  prediction.horizons.forEach((h, i) => {
    const futureHour = (hourOfDay + h) % 24;
    chartData.push({
      label: `+${h}h (${String(futureHour).padStart(2, '0')}h)`,
      actual: null,
      int8Forecast: prediction.int8Mlp[i],
      rainFused: showRainLine ? prediction.rainFused[i] : null,
      linearBaseline: prediction.linearBaseline[i],
    });
  });

  const bannerClass =
    lastDecision.mode === 'MANUAL_OVERRIDE'
      ? 'override'
      : lastDecision.mode === 'SAFE_THRESHOLD_FALLBACK'
        ? 'fallback'
        : lastDecision.action === 'IRRIGATE'
          ? 'irrigate'
          : lastDecision.action === 'SKIP_RAIN'
            ? 'skip-rain'
            : 'idle';

  const bannerIcon =
    lastDecision.mode === 'SAFE_THRESHOLD_FALLBACK' ? (
      <ShieldAlert size={19} color="#b45309" />
    ) : lastDecision.action === 'IRRIGATE' || lastDecision.action === 'FORCE_OPEN' ? (
      <Droplets size={19} color="#2563eb" />
    ) : lastDecision.action === 'SKIP_RAIN' ? (
      <CloudRain size={19} color="#0f766e" />
    ) : (
      <CheckCircle2 size={19} color="#15803d" />
    );

  const actionLabel =
    lastDecision.action === 'IRRIGATE'
      ? `Irrigate — Open Valve (${lastDecision.doseLiters.toFixed(1)} L)`
      : lastDecision.action === 'SKIP_RAIN'
        ? `Skip Watering — Rain Expected (Saved ${lastDecision.waterSavedLiters.toFixed(1)} L)`
        : lastDecision.action === 'FORCE_OPEN'
          ? `Manual Override — Valve Open (${lastDecision.doseLiters.toFixed(1)} L)`
          : lastDecision.action === 'FORCE_CLOSE'
            ? 'Manual Override — Valve Closed'
            : 'Hold — Moisture Forecast Healthy';

  const waterDiffVsControl = controlPlot.totalWaterLiters - node.totalWaterLiters;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Hero Decision Card */}
      <section className={`decision-banner ${bannerClass}`}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <div className="decision-headline">
            {bannerIcon}
            <span>{actionLabel}</span>
          </div>
          <span className="badge slate mono" style={{ fontSize: 10.5 }}>
            {lastDecision.mode}
          </span>
        </div>

        <p className="decision-reason">{lastDecision.reason}</p>

        {lastDecision.sensorAlert && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              color: '#92400e',
              background: 'rgba(255,255,255,0.75)',
              border: '1px solid #fcd34d',
              borderRadius: 8,
              padding: '6px 10px',
            }}
          >
            <AlertTriangle size={14} />
            <span>{lastDecision.sensorAlert}</span>
          </div>
        )}
      </section>

      {/* 3 Focused KPI Cards */}
      <div className="kpi-grid-3">
        <div className="kpi-box">
          <span className="kpi-label">6h Forecast (+3h / +6h)</span>
          <span className="kpi-value mono">
            {prediction.int8Mlp[2].toFixed(1)}% / {prediction.int8Mlp[5].toFixed(1)}%
          </span>
          <span className="kpi-sub">
            Min in window: <strong>{prediction.minPred6h.toFixed(1)}%</strong> (target ≥ {profile.targetMin}%)
          </span>
        </div>

        <div className="kpi-box">
          <span className="kpi-label">Edge Speed &amp; Sleep</span>
          <span className="kpi-value mono" style={{ color: '#0f766e', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Zap size={16} />
            {prediction.esp32EstLatencyMs.toFixed(1)} ms
            <span style={{ fontSize: 13, fontWeight: 600, color: '#42554b' }}>
              • {power.sleepMinutes}m
            </span>
          </span>
          <span className="kpi-sub">
            <BatteryCharging size={11} style={{ verticalAlign: 'middle' }} /> {power.batterySoc.toFixed(0)}% battery • 0.72 KB INT8 model
          </span>
        </div>

        <div className="kpi-box">
          <span className="kpi-label">Water Used vs Timer</span>
          <span className="kpi-value mono">{node.totalWaterLiters.toFixed(1)} L</span>
          <span className="kpi-sub">
            Timer: {controlPlot.totalWaterLiters.toFixed(1)} L
            {waterDiffVsControl > 0 ? ` (${waterDiffVsControl.toFixed(1)} L saved)` : ''}
          </span>
        </div>
      </div>

      {/* Forecast Chart Card */}
      <section className="card">
        <div className="card-header" style={{ marginBottom: 8 }}>
          <div>
            <h2 className="card-title">Soil Moisture Forecast — {profile.crop} ({profile.nodeId})</h2>
            <p className="card-subtitle">
              Shaded band shows ideal crop moisture ({profile.targetMin}%–{profile.targetMax}%).
            </p>
          </div>
          <span className="badge emerald mono">
            Rain: {Math.round(node.weather.rainProbability * 100)}% ({node.weather.expectedRainMm.toFixed(1)} mm)
          </span>
        </div>

        <div className="chart-box">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 12, left: -8, bottom: 2 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#edf1ee" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#e3e8e5' }} tickLine={false} />
              <YAxis domain={[15, 65]} tick={{ fontSize: 11, fill: '#64748b' }} unit="%" axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{
                  background: '#ffffff',
                  border: '1px solid #d5ddd8',
                  borderRadius: 10,
                  boxShadow: '0 4px 12px rgba(15,33,26,0.08)',
                  fontSize: 12,
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12, paddingTop: 6 }} />
              <ReferenceArea y1={profile.targetMin} y2={profile.targetMax} fill="#10b981" fillOpacity={0.08} />
              <ReferenceLine
                y={profile.targetMin}
                stroke="#0f766e"
                strokeDasharray="4 4"
                label={{ value: `Min ${profile.targetMin}%`, position: 'insideTopRight', fontSize: 10.5, fill: '#0f766e' }}
              />
              <Line
                type="monotone"
                dataKey="actual"
                name="Measured %"
                stroke="#12211a"
                strokeWidth={2.5}
                dot={{ r: 3 }}
                connectNulls={false}
              />
              <Line
                type="monotone"
                dataKey="int8Forecast"
                name="Edge AI (INT8)"
                stroke="#2563eb"
                strokeWidth={2.5}
                dot={{ r: 3.5 }}
                connectNulls={false}
              />
              {showRainLine && (
                <Line
                  type="monotone"
                  dataKey="rainFused"
                  name="With Rain Forecast"
                  stroke="#0d9488"
                  strokeWidth={2.5}
                  strokeDasharray="6 3"
                  dot={{ r: 3 }}
                  connectNulls={false}
                />
              )}
              <Line
                type="monotone"
                dataKey="linearBaseline"
                name="Linear Baseline"
                stroke="#d97706"
                strokeWidth={1.6}
                strokeDasharray="3 3"
                dot={false}
                connectNulls={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
