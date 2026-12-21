import { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Droplets,
  Radio,
  SlidersHorizontal,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  CropProfile,
  ManualOverride,
  NetworkConfig,
  NodeState,
  SensorReadings,
  WeatherForecast,
} from '../engine/types';

type ControlTab = 'sensors' | 'network' | 'valve';

interface SensorControlPanelProps {
  node: NodeState;
  network: NetworkConfig;
  onSensorChange: (patch: Partial<SensorReadings>) => void;
  onWeatherChange: (patch: Partial<WeatherForecast>) => void;
  onProfileChange: (patch: Partial<CropProfile>) => void;
  onNetworkChange: (patch: Partial<NetworkConfig>) => void;
  onToggleFault: () => void;
  onOverrideChange: (override: ManualOverride) => void;
  onBatteryChange: (soc: number) => void;
}

export function SensorControlPanel({
  node,
  network,
  onSensorChange,
  onWeatherChange,
  onProfileChange,
  onNetworkChange,
  onToggleFault,
  onOverrideChange,
  onBatteryChange,
}: SensorControlPanelProps) {
  const [tab, setTab] = useState<ControlTab>('sensors');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const { sensors, weather, profile, power, lastDecision } = node;

  return (
    <aside className="card">
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <h2 className="card-title">Controls — {profile.crop}</h2>
          <p className="card-subtitle">
            {profile.nodeId} • Target {profile.targetMin}%–{profile.targetMax}%
          </p>
        </div>
        {node.sensorFault && <span className="badge red">Fault</span>}
      </div>

      <div className="panel-tabs" role="tablist" aria-label="Control categories">
        <button
          type="button"
          className={`panel-tab ${tab === 'sensors' ? 'active' : ''}`}
          onClick={() => setTab('sensors')}
        >
          <SlidersHorizontal size={12} />
          Sensors
        </button>
        <button
          type="button"
          className={`panel-tab ${tab === 'network' ? 'active' : ''}`}
          onClick={() => setTab('network')}
        >
          <Radio size={12} />
          Network
        </button>
        <button
          type="button"
          className={`panel-tab ${tab === 'valve' ? 'active' : ''}`}
          onClick={() => setTab('valve')}
        >
          <Droplets size={12} />
          Valve
        </button>
      </div>

      {tab === 'sensors' && (
        <div className="control-group">
          <div className="slider-row">
            <div className="slider-label-row">
              <span>Soil Moisture</span>
              <span className="slider-value">{sensors.soilMoisture.toFixed(1)}%</span>
            </div>
            <input
              type="range"
              min={12}
              max={68}
              step={0.5}
              value={sensors.soilMoisture}
              onChange={(e) => onSensorChange({ soilMoisture: Number(e.target.value) })}
            />
          </div>

          <div className="slider-row">
            <div className="slider-label-row">
              <span>Air Temperature</span>
              <span className="slider-value">{sensors.airTemp.toFixed(1)} °C</span>
            </div>
            <input
              type="range"
              min={10}
              max={45}
              step={0.5}
              value={sensors.airTemp}
              onChange={(e) => onSensorChange({ airTemp: Number(e.target.value) })}
            />
          </div>

          <div className="slider-row">
            <div className="slider-label-row">
              <span>Air Humidity</span>
              <span className="slider-value">{sensors.airHumidity.toFixed(0)}%</span>
            </div>
            <input
              type="range"
              min={15}
              max={96}
              step={1}
              value={sensors.airHumidity}
              onChange={(e) => onSensorChange({ airHumidity: Number(e.target.value) })}
            />
          </div>

          <div className="slider-row">
            <div className="slider-label-row">
              <span>Rain Probability {!network.online && '(offline)'}</span>
              <span className="slider-value">{Math.round(weather.rainProbability * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(weather.rainProbability * 100)}
              onChange={(e) => onWeatherChange({ rainProbability: Number(e.target.value) / 100 })}
            />
          </div>

          <div className="slider-row">
            <div className="slider-label-row">
              <span>Expected Rain (6h)</span>
              <span className="slider-value">{weather.expectedRainMm.toFixed(1)} mm</span>
            </div>
            <input
              type="range"
              min={0}
              max={25}
              step={0.5}
              value={weather.expectedRainMm}
              onChange={(e) => onWeatherChange({ expectedRainMm: Number(e.target.value) })}
            />
          </div>

          <button
            type="button"
            className="advanced-toggle"
            onClick={() => setShowAdvanced((s) => !s)}
          >
            <span>Advanced sensors &amp; crop target</span>
            {showAdvanced ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          {showAdvanced && (
            <div className="advanced-drawer">
              <div className="slider-row">
                <div className="slider-label-row">
                  <span>Moisture Trend (dM/dt)</span>
                  <span className="slider-value">
                    {sensors.moistureRate1h >= 0 ? '+' : ''}
                    {sensors.moistureRate1h.toFixed(1)} %/h
                  </span>
                </div>
                <input
                  type="range"
                  min={-4}
                  max={3}
                  step={0.1}
                  value={sensors.moistureRate1h}
                  onChange={(e) => onSensorChange({ moistureRate1h: Number(e.target.value) })}
                />
              </div>

              <div className="slider-row">
                <div className="slider-label-row">
                  <span>Soil Temperature</span>
                  <span className="slider-value">{sensors.soilTemp.toFixed(1)} °C</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={40}
                  step={0.5}
                  value={sensors.soilTemp}
                  onChange={(e) => onSensorChange({ soilTemp: Number(e.target.value) })}
                />
              </div>

              <div className="slider-row">
                <div className="slider-label-row">
                  <span>Barometric Pressure</span>
                  <span className="slider-value">{sensors.pressure.toFixed(0)} hPa</span>
                </div>
                <input
                  type="range"
                  min={990}
                  max={1028}
                  step={0.5}
                  value={sensors.pressure}
                  onChange={(e) => onSensorChange({ pressure: Number(e.target.value) })}
                />
              </div>

              <div className="slider-row">
                <div className="slider-label-row">
                  <span>Solar Irradiance</span>
                  <span className="slider-value">{Math.round(sensors.solarIrradiance)} W/m²</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1000}
                  step={20}
                  value={sensors.solarIrradiance}
                  onChange={(e) => onSensorChange({ solarIrradiance: Number(e.target.value) })}
                />
              </div>

              <div className="slider-row">
                <div className="slider-label-row">
                  <span>Target Min Moisture</span>
                  <span className="slider-value">{profile.targetMin.toFixed(0)}%</span>
                </div>
                <input
                  type="range"
                  min={24}
                  max={48}
                  step={1}
                  value={profile.targetMin}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    onProfileChange({ targetMin: v, targetMax: Math.max(v + 8, profile.targetMax) });
                  }}
                />
              </div>

              <div className="slider-row">
                <div className="slider-label-row">
                  <span>Target Max Moisture</span>
                  <span className="slider-value">{profile.targetMax.toFixed(0)}%</span>
                </div>
                <input
                  type="range"
                  min={36}
                  max={64}
                  step={1}
                  value={profile.targetMax}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    onProfileChange({ targetMax: Math.max(profile.targetMin + 6, v) });
                  }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'network' && (
        <div className="control-group">
          <div className="toggle-grid">
            <button
              type="button"
              className={`toggle-btn ${network.online ? 'on-good' : 'on-warn'}`}
              onClick={() => onNetworkChange({ online: !network.online })}
            >
              {network.online ? <Wifi size={14} /> : <WifiOff size={14} />}
              <span>{network.online ? 'Internet ON' : 'Internet OFF'}</span>
            </button>

            <button
              type="button"
              className={`toggle-btn ${node.sensorFault ? 'on-danger' : ''}`}
              onClick={onToggleFault}
            >
              <AlertTriangle size={14} />
              <span>{node.sensorFault ? 'Fault Active' : 'Inject Fault'}</span>
            </button>
          </div>

          <div className="slider-row">
            <div className="slider-label-row">
              <span>LoRa RF Interference</span>
              <span className="slider-value">{network.interferencePct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={60}
              step={2}
              value={network.interferencePct}
              onChange={(e) => onNetworkChange({ interferencePct: Number(e.target.value) })}
            />
          </div>

          <div className="slider-row">
            <div className="slider-label-row">
              <span>Spreading Factor (SX1278)</span>
              <span className="slider-value">SF{network.loraSpreadingFactor}</span>
            </div>
            <input
              type="range"
              min={7}
              max={12}
              step={1}
              value={network.loraSpreadingFactor}
              onChange={(e) => onNetworkChange({ loraSpreadingFactor: Number(e.target.value) })}
            />
          </div>

          <div className="slider-row">
            <div className="slider-label-row">
              <span>Battery Charge (Li-ion)</span>
              <span className="slider-value">{power.batterySoc.toFixed(0)}%</span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              step={1}
              value={power.batterySoc}
              onChange={(e) => onBatteryChange(Number(e.target.value))}
            />
          </div>

          <div className="info-note">
            <span>
              <strong>Link:</strong> RSSI <span className="mono">{node.lastRssi} dBm</span> • SNR{' '}
              <span className="mono">{node.lastSnr} dB</span>
            </span>
            <span>
              <strong>Battery:</strong> <span className="mono">{power.batteryVoltage.toFixed(2)} V</span> • Sleep{' '}
              <span className="mono">{power.sleepMinutes} min</span> • Solar{' '}
              <span className="mono">+{power.solarChargeMa.toFixed(1)} mA</span>
            </span>
          </div>
        </div>
      )}

      {tab === 'valve' && (
        <div className="control-group">
          <div style={{ fontSize: 12, color: '#42554b' }}>
            Send a manual MQTT override command to <span className="mono">{profile.nodeId}</span> or let Edge AI control it automatically.
          </div>

          <div className="seg-group" role="group" aria-label="Valve override">
            <button
              type="button"
              className={`seg-btn ${node.manualOverride === 'AUTO' ? 'active' : ''}`}
              onClick={() => onOverrideChange('AUTO')}
            >
              Auto AI
            </button>
            <button
              type="button"
              className={`seg-btn ${node.manualOverride === 'OPEN' ? 'active-open' : ''}`}
              onClick={() => onOverrideChange('OPEN')}
            >
              Force Open
            </button>
            <button
              type="button"
              className={`seg-btn ${node.manualOverride === 'CLOSE' ? 'active-close' : ''}`}
              onClick={() => onOverrideChange('CLOSE')}
            >
              Force Close
            </button>
          </div>

          <div className="info-note">
            <span>
              <strong>Current state:</strong>{' '}
              {lastDecision.valveOpen
                ? `OPEN (${lastDecision.doseLiters.toFixed(1)} L dose)`
                : 'CLOSED'}
            </span>
            <span>
              <strong>Controller mode:</strong> <span className="mono">{lastDecision.mode}</span>
            </span>
            <span>
              <strong>Flow meter total:</strong> <span className="mono">{node.totalWaterLiters.toFixed(1)} L</span>
            </span>
            <span>
              <strong>Saved by rain skip:</strong>{' '}
              <span className="mono" style={{ color: '#0f766e' }}>
                {node.totalRainSavedLiters.toFixed(1)} L
              </span>
            </span>
          </div>
        </div>
      )}
    </aside>
  );
}
