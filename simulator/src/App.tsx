import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DecisionPanel } from './components/DecisionPanel';
import { EvaluationDashboard } from './components/EvaluationDashboard';
import { FieldScene } from './components/FieldScene';
import { ForecastChart } from './components/ForecastChart';
import { NavRail, TopBar, type AppTab } from './components/HeaderBar';
import { NodeTabs } from './components/NodeTabs';
import { PresetBar } from './components/PresetBar';
import { ProjectSpecView } from './components/ProjectSpecView';
import { SensorControlPanel } from './components/SensorControlPanel';
import { TelemetryConsole } from './components/TelemetryConsole';
import { ToastStack, type ToastItem } from './ui/Toasts';
import { SCENARIO_PRESETS } from './data/presets';
import {
  advanceSimulationHour,
  applyPresetToState,
  createInitialState,
  formatHourLabel,
  recomputeNodeImmediate,
  runFieldTrialBenchmark,
} from './engine/simulation';
import type {
  CropProfile,
  ManualOverride,
  NetworkConfig,
  PresetConfig,
  SensorReadings,
  SimulationState,
  WeatherForecast,
} from './engine/types';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('simulator');
  const [sim, setSim] = useState<SimulationState>(() => createInitialState());
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 10 | 60>(10);
  const [benchmarkSeed, setBenchmarkSeed] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastId = useRef(0);

  const notify = useCallback((title: string, detail?: string, tone: ToastItem['tone'] = 'good') => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, title, detail, tone }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2700);
  }, []);

  const benchmark = useMemo(() => {
    void benchmarkSeed;
    return runFieldTrialBenchmark();
  }, [benchmarkSeed]);

  useEffect(() => {
    if (!isPlaying) return;
    const intervalMs = speed === 1 ? 1500 : speed === 10 ? 750 : 280;
    const timer = window.setInterval(() => {
      setSim((prev) => advanceSimulationHour(prev));
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, speed]);

  const selectedNode =
    sim.nodes.find((n) => n.profile.nodeId === sim.selectedNodeId) ?? sim.nodes[0];

  function handleSelectPreset(preset: PresetConfig) {
    setSim((prev) => applyPresetToState(prev, preset));
    notify(`Scenario · ${preset.name}`, preset.description, preset.badgeColor === 'red' ? 'bad' : preset.badgeColor === 'amber' ? 'warn' : 'water');
  }

  function handleJumpToPreset(presetId: string) {
    const preset = SCENARIO_PRESETS.find((p) => p.id === presetId);
    if (preset) {
      setSim((prev) => applyPresetToState(prev, preset));
      setActiveTab('simulator');
      notify(`Scenario · ${preset.name}`, preset.description, 'water');
    }
  }

  function handleSensorChange(patch: Partial<SensorReadings>) {
    setSim((prev) => {
      const updatedNodes = prev.nodes.map((n) =>
        n.profile.nodeId === prev.selectedNodeId
          ? { ...n, sensors: { ...n.sensors, ...patch } }
          : n
      );
      return recomputeNodeImmediate(
        { ...prev, nodes: updatedNodes, isCustomized: true },
        prev.selectedNodeId
      );
    });
  }

  function handleWeatherChange(patch: Partial<WeatherForecast>) {
    setSim((prev) => {
      const updatedNodes = prev.nodes.map((n) =>
        n.profile.nodeId === prev.selectedNodeId
          ? { ...n, weather: { ...n.weather, ...patch } }
          : n
      );
      return recomputeNodeImmediate(
        { ...prev, nodes: updatedNodes, isCustomized: true },
        prev.selectedNodeId
      );
    });
  }

  function handleProfileChange(patch: Partial<CropProfile>) {
    setSim((prev) => {
      const updatedNodes = prev.nodes.map((n) =>
        n.profile.nodeId === prev.selectedNodeId
          ? { ...n, profile: { ...n.profile, ...patch } }
          : n
      );
      return recomputeNodeImmediate(
        { ...prev, nodes: updatedNodes, isCustomized: true },
        prev.selectedNodeId
      );
    });
  }

  function handleBatteryChange(soc: number) {
    setSim((prev) => {
      const updatedNodes = prev.nodes.map((n) =>
        n.profile.nodeId === prev.selectedNodeId
          ? { ...n, power: { ...n.power, batterySoc: soc } }
          : n
      );
      return recomputeNodeImmediate(
        { ...prev, nodes: updatedNodes, isCustomized: true },
        prev.selectedNodeId
      );
    });
  }

  function handleNetworkChange(patch: Partial<NetworkConfig>) {
    if (patch.online !== undefined && patch.online !== sim.network.online) {
      notify(patch.online ? 'Internet restored' : 'Internet link dropped', patch.online ? 'Flushing buffered MQTT messages' : 'Switching to offline Edge AI', patch.online ? 'good' : 'warn');
    }
    setSim((prev) => {
      const timeLabel = formatHourLabel(prev.hourIndex, prev.hourOfDay);
      const nextOnline = patch.online !== undefined ? patch.online : prev.network.online;
      const reconnected = !prev.network.online && nextOnline && prev.network.offlineBuffer.length > 0;
      const wentOffline = prev.network.online && !nextOnline;

      let nextLogId = prev.nextLogId;
      const extraLogs = [];
      let nextBuffer = prev.network.offlineBuffer;

      if (reconnected) {
        extraLogs.push({
          id: nextLogId++,
          timeLabel,
          category: 'MQTT' as const,
          nodeId: 'GATEWAY',
          message: `Internet restored! Flushed ${prev.network.offlineBuffer.length} buffered offline message(s) to Mosquitto.`,
        });
        nextBuffer = [];
      } else if (wentOffline) {
        extraLogs.push({
          id: nextLogId++,
          timeLabel,
          category: 'BUF' as const,
          nodeId: 'GATEWAY',
          message: 'Internet link dropped -> switching to Tier-2 Offline Edge AI & local MQTT ring buffer.',
          buffered: true,
        });
      }

      const nextState: SimulationState = {
        ...prev,
        isCustomized: true,
        network: { ...prev.network, ...patch, offlineBuffer: nextBuffer },
        logs: [...extraLogs, ...prev.logs].slice(0, 80),
        nextLogId,
      };
      return recomputeNodeImmediate(nextState, prev.selectedNodeId);
    });
  }

  function handleToggleFault() {
    notify(selectedNode.sensorFault ? 'Sensor fault cleared' : 'Fault injected', selectedNode.sensorFault ? 'Back to Edge AI prediction mode' : 'Tier-3 safe threshold fallback engaged', selectedNode.sensorFault ? 'good' : 'bad');
    setSim((prev) => {
      const timeLabel = formatHourLabel(prev.hourIndex, prev.hourOfDay);
      const target = prev.nodes.find((n) => n.profile.nodeId === prev.selectedNodeId);
      const nextFault = !(target?.sensorFault ?? false);
      const updatedNodes = prev.nodes.map((n) =>
        n.profile.nodeId === prev.selectedNodeId ? { ...n, sensorFault: nextFault } : n
      );
      const extraLog = {
        id: prev.nextLogId,
        timeLabel,
        category: 'EDGE' as const,
        nodeId: prev.selectedNodeId,
        message: nextFault
          ? 'FAULT INJECTED -> EMA spike filter clamped reading; Tier-3 SAFE_THRESHOLD_FALLBACK active.'
          : 'Sensor fault cleared -> returning to Edge AI prediction mode.',
      };
      return recomputeNodeImmediate(
        {
          ...prev,
          nodes: updatedNodes,
          isCustomized: true,
          logs: [extraLog, ...prev.logs].slice(0, 80),
          nextLogId: prev.nextLogId + 1,
        },
        prev.selectedNodeId
      );
    });
  }

  function handleOverrideChange(manualOverride: ManualOverride) {
    if (manualOverride !== selectedNode.manualOverride) {
      notify(`Valve · ${manualOverride === 'AUTO' ? 'Auto AI' : manualOverride === 'OPEN' ? 'Force open' : 'Force close'}`, `Command sent to ${selectedNode.profile.nodeId}`, manualOverride === 'OPEN' ? 'water' : 'good');
    }
    setSim((prev) => {
      const timeLabel = formatHourLabel(prev.hourIndex, prev.hourOfDay);
      const updatedNodes = prev.nodes.map((n) =>
        n.profile.nodeId === prev.selectedNodeId ? { ...n, manualOverride } : n
      );
      const extraLog = {
        id: prev.nextLogId,
        timeLabel,
        category: 'MQTT' as const,
        nodeId: prev.selectedNodeId,
        message: `PUB farm/${prev.selectedNodeId.toLowerCase()}/command -> "${manualOverride}"`,
      };
      return recomputeNodeImmediate(
        {
          ...prev,
          nodes: updatedNodes,
          isCustomized: true,
          logs: [extraLog, ...prev.logs].slice(0, 80),
          nextLogId: prev.nextLogId + 1,
        },
        prev.selectedNodeId
      );
    });
  }

  const isSim = activeTab === 'simulator';

  return (
    <div className="app">
      <NavRail activeTab={activeTab} isPlaying={isPlaying} onTabChange={setActiveTab} />

      <div className={`main ${isSim ? 'is-sim' : ''}`}>
        <TopBar
          hourIndex={sim.hourIndex}
          hourOfDay={sim.hourOfDay}
          isPlaying={isPlaying}
          speed={speed}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          onSpeedChange={setSpeed}
          onStepHour={() => setSim((prev) => advanceSimulationHour(prev))}
          onReset={() => {
            setIsPlaying(false);
            setSim(createInitialState());
            notify('Simulation reset', 'Back to Day 1', 'warn');
          }}
        />

        <div className="view" key={activeTab}>
          {isSim && (
            <>
              <PresetBar
                activePresetId={sim.activePresetId}
                isCustomized={sim.isCustomized}
                onSelectPreset={handleSelectPreset}
              />

              <div className="grid">
                <div className="col area-ctrl">
                  <SensorControlPanel
                    node={selectedNode}
                    network={sim.network}
                    onSensorChange={handleSensorChange}
                    onWeatherChange={handleWeatherChange}
                    onProfileChange={handleProfileChange}
                    onNetworkChange={handleNetworkChange}
                    onToggleFault={handleToggleFault}
                    onOverrideChange={handleOverrideChange}
                    onBatteryChange={handleBatteryChange}
                  />
                </div>

                <div className="col area-stage">
                  <NodeTabs
                    nodes={sim.nodes}
                    selectedNodeId={sim.selectedNodeId}
                    controlPlot={sim.controlPlot}
                    onSelectNode={(nodeId) => setSim((prev) => ({ ...prev, selectedNodeId: nodeId }))}
                  />
                  <FieldScene
                    node={selectedNode}
                    network={sim.network}
                    hourOfDay={sim.hourOfDay}
                    hourIndex={sim.hourIndex}
                  />
                  <ForecastChart node={selectedNode} network={sim.network} hourOfDay={sim.hourOfDay} />
                </div>

                <div className="col area-side">
                  <div className="col">
                    <DecisionPanel node={selectedNode} controlPlot={sim.controlPlot} />
                  </div>
                  <TelemetryConsole
                    logs={sim.logs}
                    offlineBufferCount={sim.network.offlineBuffer.length}
                    isPlaying={isPlaying}
                  />
                </div>
              </div>
            </>
          )}

          {activeTab === 'evaluation' && (
            <EvaluationDashboard
              benchmark={benchmark}
              onRerunBenchmark={() => {
                setBenchmarkSeed((s) => s + 1);
                notify('Field trial re-run', '14-day benchmark recomputed', 'water');
              }}
            />
          )}

          {activeTab === 'spec' && <ProjectSpecView onJumpToPreset={handleJumpToPreset} />}
        </div>

        <footer className="app-footer">
          <span>Predictive Smart Irrigation with Edge AI — Internet of Things (IoT) • Instructor: Dr. Fatima Abdullah</span>
          <span>Abdullah Ijaz (465756) • Muhammad Abdullah (460195) • Abd ur Rehman (453956) • Mohammad Taimoor Asad (458118)</span>
        </footer>
      </div>

      <ToastStack toasts={toasts} />
    </div>
  );
}
