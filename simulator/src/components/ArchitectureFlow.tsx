import { ArrowRight, BatteryCharging, Droplets, Radio, Wifi, WifiOff } from 'lucide-react';
import { getPdrPct } from '../engine/network';
import type { ControlPlotState, NetworkConfig, NodeState } from '../engine/types';

interface ArchitectureFlowProps {
  nodes: NodeState[];
  selectedNodeId: string;
  controlPlot: ControlPlotState;
  network: NetworkConfig;
  onSelectNode: (nodeId: string) => void;
}

export function ArchitectureFlow({
  nodes,
  selectedNodeId,
  controlPlot,
  network,
  onSelectNode,
}: ArchitectureFlowProps) {
  const selected = nodes.find((n) => n.profile.nodeId === selectedNodeId) ?? nodes[0];
  const pdr = getPdrPct(network.totalPacketsSent, network.totalPacketsDelivered);

  return (
    <section className="card-compact">
      <div className="pipeline-strip">
        {/* 1. Perception: clickable field nodes + control plot */}
        <div className="pipeline-nodes">
          {nodes.map((node) => {
            const isSel = node.profile.nodeId === selectedNodeId;
            const dotClass = node.sensorFault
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
                className={`node-pill ${isSel ? 'selected' : ''}`}
                onClick={() => onSelectNode(node.profile.nodeId)}
              >
                <span className={`status-dot ${dotClass}`} />
                <span>{node.profile.crop}</span>
                <span className="mono" style={{ color: '#0f766e', fontWeight: 700, fontSize: 11.5 }}>
                  {node.sensors.soilMoisture.toFixed(0)}%
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 10.5, color: '#718379' }}>
                  <BatteryCharging size={11} />
                  {Math.round(node.power.batterySoc)}%
                </span>
              </button>
            );
          })}

          <div className="node-pill control" title="Timer-based control plot (fixed 06:00 & 18:00)">
            <span>Timer Plot</span>
            <span className="mono" style={{ fontSize: 11 }}>{controlPlot.soilMoisture.toFixed(0)}%</span>
          </div>
        </div>

        <div className="pipeline-arrow">
          <ArrowRight size={15} />
        </div>

        {/* 2. Network: LoRa + MQTT */}
        <div className="pipeline-meta">
          <span className="pipeline-meta-title">Network</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
            <Radio size={13} color="#0f766e" />
            SF{network.loraSpreadingFactor} • PDR {pdr}%
          </span>
          <span className={`badge ${network.online ? 'green' : 'amber'}`}>
            {network.online ? <Wifi size={11} /> : <WifiOff size={11} />}
            {network.online ? 'MQTT Online' : `Offline (${network.offlineBuffer.length})`}
          </span>
        </div>

        <div className="pipeline-arrow">
          <ArrowRight size={15} />
        </div>

        {/* 3. Edge AI Controller & Valve */}
        <div className="pipeline-meta">
          <span className="pipeline-meta-title">Edge AI</span>
          <span className="mono" style={{ fontSize: 11, fontWeight: 600 }}>
            {selected.lastDecision.mode}
          </span>
          <span className={`badge ${selected.lastDecision.valveOpen ? 'blue' : 'slate'}`}>
            <Droplets size={11} />
            {selected.lastDecision.valveOpen
              ? `OPEN ${selected.lastDecision.doseLiters.toFixed(1)}L`
              : 'CLOSED'}
          </span>
        </div>
      </div>
    </section>
  );
}
