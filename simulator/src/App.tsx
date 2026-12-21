import { useEffect, useMemo, useState } from 'react';
import { ArchitectureFlow } from './components/ArchitectureFlow';
import { EvaluationDashboard } from './components/EvaluationDashboard';
import { ForecastAndDecision } from './components/ForecastAndDecision';
import { HeaderBar, type AppTab } from './components/HeaderBar';
import { PresetBar } from './components/PresetBar';
import { ProjectSpecView } from './components/ProjectSpecView';
import { SensorControlPanel } from './components/SensorControlPanel';
import { TelemetryConsole } from './components/TelemetryConsole';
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
  }

  function handleJumpToPreset(presetId: string) {
    const preset = SCENARIO_PRESETS.find((p) => p.id === presetId);
    if (preset) {
      setSim((prev) => applyPresetToState(prev, preset));
      setActiveTab('simulator');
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

  return (
    <div className="app-shell">
      <HeaderBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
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
        }}
      />

      <main className="main-container">
        {activeTab === 'simulator' && (
          <>
            <PresetBar
              activePresetId={sim.activePresetId}
              isCustomized={sim.isCustomized}
              onSelectPreset={handleSelectPreset}
            />

            <ArchitectureFlow
              nodes={sim.nodes}
              selectedNodeId={sim.selectedNodeId}
              controlPlot={sim.controlPlot}
              network={sim.network}
              onSelectNode={(nodeId) =>
                setSim((prev) => ({ ...prev, selectedNodeId: nodeId }))
              }
            />

            <div className="sim-workspace">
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

              <div className="right-stack">
                <ForecastAndDecision
                  node={selectedNode}
                  controlPlot={sim.controlPlot}
                  network={sim.network}
                  hourOfDay={sim.hourOfDay}
                />
                <TelemetryConsole
                  logs={sim.logs}
                  offlineBufferCount={sim.network.offlineBuffer.length}
                />
              </div>
            </div>
          </>
        )}

        {activeTab === 'evaluation' && (
          <EvaluationDashboard
            benchmark={benchmark}
            onRerunBenchmark={() => setBenchmarkSeed((s) => s + 1)}
          />
        )}

        {activeTab === 'spec' && (
          <ProjectSpecView onJumpToPreset={handleJumpToPreset} />
        )}
      </main>

      <footer className="app-footer">
        <span>Predictive Smart Irrigation with Edge AI — Internet of Things (IoT) • Instructor: Dr. Fatima Abdullah</span>
        <span>Abdullah Ijaz (465756) • Muhammad Abdullah (460195) • Abd ur Rehman (453956) • Mohammad Taimoor Asad (458118)</span>
      </footer>
    </div>
  );
}
