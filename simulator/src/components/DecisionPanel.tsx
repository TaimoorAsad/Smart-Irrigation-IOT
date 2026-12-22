import { AlertTriangle, CheckCircle2, CloudRain, Droplets, ShieldAlert, Hand } from 'lucide-react';
import type { ControlPlotState, NodeState } from '../engine/types';
import { AnimatedNumber } from '../ui/AnimatedNumber';

interface DecisionPanelProps {
  node: NodeState;
  controlPlot: ControlPlotState;
}

function headline(node: NodeState): { cls: string; title: string; sub: string; Icon: typeof Droplets; key: string } {
  const d = node.lastDecision;
  const cls =
    d.mode === 'MANUAL_OVERRIDE'
      ? 'override'
      : d.mode === 'SAFE_THRESHOLD_FALLBACK'
        ? 'fallback'
        : d.action === 'IRRIGATE'
          ? 'irrigate'
          : d.action === 'SKIP_RAIN'
            ? 'skip-rain'
            : 'idle';

  switch (d.action) {
    case 'IRRIGATE':
      return { cls, title: 'Irrigate now.', sub: `Open valve · ${d.doseLiters.toFixed(1)} L`, Icon: Droplets, key: cls + d.action };
    case 'SKIP_RAIN':
      return { cls, title: 'Skip watering.', sub: `Rain expected · saved ${d.waterSavedLiters.toFixed(1)} L`, Icon: CloudRain, key: cls + d.action };
    case 'FORCE_OPEN':
      return { cls, title: 'Manual override.', sub: `Valve open · ${d.doseLiters.toFixed(1)} L`, Icon: Hand, key: cls + d.action };
    case 'FORCE_CLOSE':
      return { cls, title: 'Manual override.', sub: 'Valve closed', Icon: Hand, key: cls + d.action };
    default:
      return {
        cls,
        title: 'Hold steady.',
        sub: d.mode === 'SAFE_THRESHOLD_FALLBACK' ? 'Safe threshold fallback' : 'Moisture forecast healthy',
        Icon: d.mode === 'SAFE_THRESHOLD_FALLBACK' ? ShieldAlert : CheckCircle2,
        key: cls + d.action,
      };
  }
}

export function DecisionPanel({ node, controlPlot }: DecisionPanelProps) {
  const { lastDecision, profile, power, sensors } = node;
  const { prediction } = lastDecision;
  const h = headline(node);

  const tier = lastDecision.mode === 'ONLINE_FORECAST_AI' ? 0 : lastDecision.mode === 'OFFLINE_EDGE_AI' ? 1 : lastDecision.mode === 'SAFE_THRESHOLD_FALLBACK' ? 2 : -1;

  const saved = controlPlot.totalWaterLiters - node.totalWaterLiters;
  const waterMax = Math.max(1, controlPlot.totalWaterLiters, node.totalWaterLiters);
  const bandPct = node.totalTrackedHours > 0 ? (node.moistureInBandHours / node.totalTrackedHours) * 100 : 100;
  const timerBandPct = controlPlot.totalTrackedHours > 0 ? (controlPlot.moistureInBandHours / controlPlot.totalTrackedHours) * 100 : 100;
  const minPred = prediction.minPred6h;
  const predOk = minPred >= profile.targetMin;

  return (
    <>
      <section className={`decision ${h.cls}`} aria-live="polite">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div className="eyebrow">Edge AI decision</div>
          <span className="pill">{lastDecision.mode}</span>
        </div>
        <h2 key={h.key}>
          {h.title}
          <span>{h.sub}</span>
        </h2>
        <p>{lastDecision.reason}</p>
        {lastDecision.sensorAlert && (
          <div className="alert">
            <AlertTriangle size={14} style={{ flex: 'none', marginTop: 1 }} />
            <span>{lastDecision.sensorAlert}</span>
          </div>
        )}
        <div className="tiers" title="Control tier in use">
          {['T1 CLOUD', 'T2 OFFLINE', 'T3 SAFE'].map((t, i) => (
            <span key={t} className={tier === i ? 'on' : ''}>
              {t}
            </span>
          ))}
        </div>
        <h.Icon className="bg-ico" size={150} strokeWidth={1.5} />
      </section>

      <div className="kpis">
        <div className="card kpi">
          <div className="eyebrow">Forecast +3h / +6h</div>
          <div className="n">
            <AnimatedNumber value={prediction.int8Mlp[2]} decimals={0} />/<AnimatedNumber value={prediction.int8Mlp[5]} decimals={0} />
            <small>%</small>
          </div>
          <div className="s">
            Min <b>{minPred.toFixed(1)}%</b> {predOk ? '≥' : '<'} target {profile.targetMin}%
          </div>
          <div className="bar">
            <i className={predOk ? 'leaf' : 'amber'} style={{ width: `${Math.min(100, (minPred / 70) * 100)}%` }} />
          </div>
        </div>

        <div className="card kpi">
          <div className="eyebrow">Water used</div>
          <div className="n">
            <AnimatedNumber value={node.totalWaterLiters} decimals={1} />
            <small>L</small>
          </div>
          <div className="s">
            Timer {controlPlot.totalWaterLiters.toFixed(1)} L{saved > 0 ? ` · ${saved.toFixed(1)} L saved` : ''}
          </div>
          <div className="bar">
            <i className="water" style={{ width: `${(node.totalWaterLiters / waterMax) * 100}%` }} />
          </div>
        </div>

        <div className="card kpi">
          <div className="eyebrow">In-band time</div>
          <div className="n">
            <AnimatedNumber value={bandPct} decimals={0} />
            <small>%</small>
          </div>
          <div className="s">Timer plot {timerBandPct.toFixed(0)}%</div>
          <div className="bar">
            <i className="leaf" style={{ width: `${bandPct}%` }} />
          </div>
        </div>

        <div className="card kpi">
          <div className="eyebrow">Edge speed</div>
          <div className="n">
            <AnimatedNumber value={prediction.esp32EstLatencyMs} decimals={1} />
            <small>ms</small>
          </div>
          <div className="s">
            Sleep {power.sleepMinutes} min · {power.batterySoc.toFixed(0)}% battery · {sensors.solarIrradiance > 0 ? 'solar on' : 'no sun'}
          </div>
          <div className="bar">
            <i className={power.batterySoc < 30 ? 'amber' : 'clay'} style={{ width: `${power.batterySoc}%` }} />
          </div>
        </div>
      </div>
    </>
  );
}
