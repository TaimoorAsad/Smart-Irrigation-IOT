import { BatteryCharging, Cherry, Sprout, Timer, Wheat } from 'lucide-react';
import type { ControlPlotState, NodeState } from '../engine/types';
import { AnimatedNumber } from '../ui/AnimatedNumber';

interface NodeTabsProps {
  nodes: NodeState[];
  selectedNodeId: string;
  controlPlot: ControlPlotState;
  onSelectNode: (nodeId: string) => void;
}

function CropIcon({ crop }: { crop: string }) {
  const c = crop.toLowerCase();
  if (c.includes('wheat')) return <Wheat size={18} />;
  if (c.includes('tomato')) return <Cherry size={18} />;
  return <Sprout size={18} />;
}

export function NodeTabs({ nodes, selectedNodeId, controlPlot, onSelectNode }: NodeTabsProps) {
  return (
    <div className="nodes" role="tablist" aria-label="Field nodes">
      {nodes.map((node) => {
        const on = node.profile.nodeId === selectedNodeId;
        const dot = node.sensorFault
          ? 'red'
          : node.lastDecision.valveOpen
            ? 'blue'
            : node.lastDecision.action === 'SKIP_RAIN'
              ? 'amber'
              : 'green';
        return (
          <button
            key={node.profile.nodeId}
            type="button"
            role="tab"
            aria-selected={on}
            className={`node ${on ? 'on' : ''}`}
            onClick={() => onSelectNode(node.profile.nodeId)}
          >
            <span className={`st ${dot}`} />
            <span className="pl">
              <CropIcon crop={node.profile.crop} />
            </span>
            <span className="nm">
              <b>{node.profile.crop}</b>
              <small>
                {node.profile.nodeId.replace('NODE-', 'N')} · <BatteryCharging size={10} />
                {Math.round(node.power.batterySoc)}%
              </small>
            </span>
            <span className="pc">
              <AnimatedNumber value={node.sensors.soilMoisture} />%
            </span>
          </button>
        );
      })}

      <div className="node timer" title="Timer-based control plot (fixed 06:00 & 18:00)">
        <span className="pl">
          <Timer size={18} />
        </span>
        <span className="nm">
          <b style={{ color: 'var(--muted)' }}>Timer</b>
          <small>06 · 18h</small>
        </span>
        <span className="pc">
          <AnimatedNumber value={controlPlot.soilMoisture} />%
        </span>
      </div>
    </div>
  );
}
