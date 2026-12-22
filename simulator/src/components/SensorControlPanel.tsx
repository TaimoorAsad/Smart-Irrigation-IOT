import { useState, type CSSProperties } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  ChevronDown,
  CloudRain,
  Droplets,
  Gauge,
  Radio,
  SlidersHorizontal,
  Sun,
  Thermometer,
  Waves,
  Wifi,
  WifiOff,
  Wind,
  Zap,
} from 'lucide-react';
import type {
  CropProfile,
  ManualOverride,
  NetworkConfig,
  NodeState,
  SensorReadings,
  WeatherForecast,
} from '../engine/types';
import { PressButton } from '../ui/PressButton';
import { Slider } from '../ui/Slider';

type ControlTab = 'sensors' | 'network' | 'valve';
const TABS: Array<{ id: ControlTab; label: string; icon: typeof Radio }> = [
  { id: 'sensors', label: 'Sensors', icon: SlidersHorizontal },
  { id: 'network', label: 'Network', icon: Radio },
  { id: 'valve', label: 'Valve', icon: Droplets },
];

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

const ico = (Icon: typeof Sun, color: string) => <Icon size={14} color={color} strokeWidth={2.2} />;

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
  const tabIndex = TABS.findIndex((t) => t.id === tab);

  return (
    <aside className="card controls" aria-label="Simulation controls">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div>
          <div className="eyebrow">Control deck</div>
          <div className="h" style={{ marginTop: 5 }}>
            {profile.crop} · {profile.nodeId}
          </div>
        </div>
        {node.sensorFault ? (
          <span className="badge red">Fault</span>
        ) : (
          <span className="badge slate">
            {profile.targetMin}–{profile.targetMax}%
          </span>
        )}
      </div>

      <div className="tabs" role="tablist" aria-label="Control categories">
        <div className="thumb" style={{ transform: `translateX(${tabIndex * 100}%)` } as CSSProperties} />
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            <Icon size={12} />
            {label}
          </button>
        ))}
      </div>

      <div className="controls-body">
        {tab === 'sensors' && (
          <div className="tab-pane" key="sensors">
            <Slider
              label="Soil moisture"
              icon={ico(Droplets, '#2c7da3')}
              tone="water"
              value={sensors.soilMoisture}
              min={12}
              max={68}
              step={0.5}
              display={`${sensors.soilMoisture.toFixed(1)} %`}
              onChange={(v) => onSensorChange({ soilMoisture: v })}
            />
            <Slider
              label="Air temperature"
              icon={ico(Thermometer, '#e2a21f')}
              tone="amber"
              value={sensors.airTemp}
              min={10}
              max={45}
              step={0.5}
              display={`${sensors.airTemp.toFixed(1)} °C`}
              onChange={(v) => onSensorChange({ airTemp: v })}
            />
            <Slider
              label="Air humidity"
              icon={ico(Wind, '#5f8f2f')}
              value={sensors.airHumidity}
              min={15}
              max={96}
              step={1}
              display={`${sensors.airHumidity.toFixed(0)} %`}
              onChange={(v) => onSensorChange({ airHumidity: v })}
            />
            <Slider
              label="Solar irradiance"
              icon={ico(Sun, '#e2a21f')}
              tone="amber"
              value={sensors.solarIrradiance}
              min={0}
              max={1000}
              step={20}
              display={`${Math.round(sensors.solarIrradiance)} W/m²`}
              onChange={(v) => onSensorChange({ solarIrradiance: v })}
            />
            <div className="sep" />
            <Slider
              label={`Rain probability${!network.online ? ' (offline)' : ''}`}
              icon={ico(CloudRain, '#2c7da3')}
              tone="water"
              value={Math.round(weather.rainProbability * 100)}
              min={0}
              max={100}
              step={5}
              display={`${Math.round(weather.rainProbability * 100)} %`}
              onChange={(v) => onWeatherChange({ rainProbability: v / 100 })}
            />
            <Slider
              label="Expected rain (6h)"
              icon={ico(Waves, '#2c7da3')}
              tone="water"
              value={weather.expectedRainMm}
              min={0}
              max={25}
              step={0.5}
              display={`${weather.expectedRainMm.toFixed(1)} mm`}
              onChange={(v) => onWeatherChange({ expectedRainMm: v })}
            />

            <button type="button" className={`adv-toggle ${showAdvanced ? 'open' : ''}`} onClick={() => setShowAdvanced((s) => !s)} aria-expanded={showAdvanced}>
              <span>Advanced sensors &amp; crop target</span>
              <ChevronDown size={15} />
            </button>
            <div className={`collapse ${showAdvanced ? 'open' : ''}`}>
              <div>
                <div className="tab-pane">
                  <Slider
                    label="Moisture trend (dM/dt)"
                    icon={ico(Zap, '#76765e')}
                    tone="slate"
                    value={sensors.moistureRate1h}
                    min={-4}
                    max={3}
                    step={0.1}
                    display={`${sensors.moistureRate1h >= 0 ? '+' : ''}${sensors.moistureRate1h.toFixed(1)} %/h`}
                    onChange={(v) => onSensorChange({ moistureRate1h: v })}
                  />
                  <Slider
                    label="Soil temperature"
                    icon={ico(Thermometer, '#b9835a')}
                    tone="clay"
                    value={sensors.soilTemp}
                    min={10}
                    max={40}
                    step={0.5}
                    display={`${sensors.soilTemp.toFixed(1)} °C`}
                    onChange={(v) => onSensorChange({ soilTemp: v })}
                  />
                  <Slider
                    label="Barometric pressure"
                    icon={ico(Gauge, '#76765e')}
                    tone="slate"
                    value={sensors.pressure}
                    min={990}
                    max={1028}
                    step={0.5}
                    display={`${sensors.pressure.toFixed(0)} hPa`}
                    onChange={(v) => onSensorChange({ pressure: v })}
                  />
                  <Slider
                    label="Target min moisture"
                    value={profile.targetMin}
                    min={24}
                    max={48}
                    step={1}
                    display={`${profile.targetMin.toFixed(0)} %`}
                    onChange={(v) => onProfileChange({ targetMin: v, targetMax: Math.max(v + 8, profile.targetMax) })}
                  />
                  <Slider
                    label="Target max moisture"
                    value={profile.targetMax}
                    min={36}
                    max={64}
                    step={1}
                    display={`${profile.targetMax.toFixed(0)} %`}
                    onChange={(v) => onProfileChange({ targetMax: Math.max(profile.targetMin + 6, v) })}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'network' && (
          <div className="tab-pane" key="network">
            <Slider
              label="LoRa RF interference"
              icon={ico(Radio, '#2c7da3')}
              tone="water"
              value={network.interferencePct}
              min={0}
              max={60}
              step={2}
              display={`${network.interferencePct} %`}
              onChange={(v) => onNetworkChange({ interferencePct: v })}
            />
            <Slider
              label="Spreading factor (SX1278)"
              icon={ico(Waves, '#5f8f2f')}
              value={network.loraSpreadingFactor}
              min={7}
              max={12}
              step={1}
              display={`SF${network.loraSpreadingFactor}`}
              onChange={(v) => onNetworkChange({ loraSpreadingFactor: v })}
            />
            <Slider
              label="Battery charge (Li-ion)"
              icon={ico(BatteryCharging, '#5f8f2f')}
              value={power.batterySoc}
              min={10}
              max={100}
              step={1}
              display={`${power.batterySoc.toFixed(0)} %`}
              onChange={(v) => onBatteryChange(v)}
            />
            <div className="readout">
              <div>
                <b>Link</b>
                <span className="mono">
                  RSSI {node.lastRssi} dBm · SNR {node.lastSnr} dB
                </span>
              </div>
              <div>
                <b>Battery</b>
                <span className="mono">
                  {power.batteryVoltage.toFixed(2)} V · sleep {power.sleepMinutes} min
                </span>
              </div>
              <div>
                <b>Solar</b>
                <span className="mono">+{power.solarChargeMa.toFixed(1)} mA</span>
              </div>
              <div>
                <b>Packets</b>
                <span className="mono">
                  {network.totalPacketsDelivered}/{network.totalPacketsSent} · {network.totalRetransmissions} retx
                </span>
              </div>
            </div>
          </div>
        )}

        {tab === 'valve' && (
          <div className="tab-pane" key="valve">
            <p style={{ fontSize: 12, color: 'var(--ink-3)', lineHeight: 1.5 }}>
              Send a manual MQTT override command to <span className="mono">{profile.nodeId}</span> using the switch below, or leave it on{' '}
              <b>AUTO</b> and let Edge AI control the valve.
            </p>
            <div className="readout">
              <div>
                <b>Current state</b>
                <span className="mono">{lastDecision.valveOpen ? `OPEN · ${lastDecision.doseLiters.toFixed(1)} L` : 'CLOSED'}</span>
              </div>
              <div>
                <b>Controller mode</b>
                <span className="mono">{lastDecision.mode}</span>
              </div>
              <div>
                <b>Override</b>
                <span className="mono">{node.manualOverride}</span>
              </div>
              <div>
                <b>Flow meter total</b>
                <span className="mono">{node.totalWaterLiters.toFixed(1)} L</span>
              </div>
              <div>
                <b>Saved by rain skip</b>
                <span className="mono" style={{ color: 'var(--teal)' }}>
                  {node.totalRainSavedLiters.toFixed(1)} L
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="controls-foot">
        <div className="tg">
          <PressButton className={node.sensorFault ? 'danger-on' : 'warn-on'} onClick={onToggleFault} aria-pressed={node.sensorFault}>
            <AlertTriangle size={14} />
            {node.sensorFault ? 'Fault active' : 'Inject fault'}
          </PressButton>
          <PressButton className={network.online ? 'good-on' : 'warn-on'} onClick={() => onNetworkChange({ online: !network.online })} aria-pressed={network.online}>
            {network.online ? <Wifi size={14} /> : <WifiOff size={14} />}
            {network.online ? 'Internet on' : 'Internet off'}
          </PressButton>
        </div>
        <div className="seg ovr" role="group" aria-label="Valve override">
          {(['AUTO', 'OPEN', 'CLOSE'] as const).map((o) => (
            <button key={o} type="button" className={node.manualOverride === o ? `on ${o.toLowerCase()}` : ''} onClick={() => onOverrideChange(o)}>
              {o === 'AUTO' ? 'AUTO AI' : o === 'OPEN' ? 'FORCE OPEN' : 'FORCE CLOSE'}
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}
