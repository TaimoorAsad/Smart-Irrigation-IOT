export type DecisionMode =
  | 'ONLINE_FORECAST_AI'
  | 'OFFLINE_EDGE_AI'
  | 'SAFE_THRESHOLD_FALLBACK'
  | 'MANUAL_OVERRIDE';

export type ManualOverride = 'AUTO' | 'OPEN' | 'CLOSE';

export type LogCategory = 'LoRa' | 'MQTT' | 'EDGE' | 'BUF';

export interface SensorReadings {
  soilMoisture: number; // % volumetric
  soilTemp: number; // °C (DS18B20)
  airTemp: number; // °C (BME280)
  airHumidity: number; // % RH (BME280)
  pressure: number; // hPa (BME280)
  moistureRate1h: number; // %/h
  solarIrradiance: number; // W/m²
}

export interface WeatherForecast {
  rainProbability: number; // 0..1
  expectedRainMm: number; // mm in next 6h
}

export interface CropProfile {
  nodeId: string;
  name: string;
  crop: string;
  kc: number;
  targetMin: number;
  targetMax: number;
  fieldCapacity: number;
  wiltingPoint: number;
  safeThreshold: number;
  baseMoisture: number;
}

export interface PowerState {
  batterySoc: number; // 0..100%
  batteryVoltage: number; // 3.2..4.2V
  sleepMinutes: number; // 5 | 15 | 30 | 60
  avgCurrentMa: number;
  solarChargeMa: number;
  netCurrentMa: number;
  estimatedDaysNoSolar: number;
  estimatedDaysWithSolar: number;
}

export interface EdgePrediction {
  horizons: number[]; // [1,2,3,4,5,6]
  int8Mlp: number[]; // local INT8 MLP no-rain predictions
  linearBaseline: number[]; // Ridge linear regression predictions
  rainFused: number[]; // forecast-aware adjusted predictions
  inferenceLatencyMs: number;
  esp32EstLatencyMs: number;
  minPred6h: number;
  minRainFused6h: number;
}

export interface EdgeDecision {
  mode: DecisionMode;
  action: 'IRRIGATE' | 'SKIP_RAIN' | 'IDLE' | 'FORCE_OPEN' | 'FORCE_CLOSE';
  valveOpen: boolean;
  doseLiters: number;
  waterSavedLiters: number;
  reason: string;
  prediction: EdgePrediction;
  sensorAlert: string | null;
  filteredMoisture: number;
  evaluatedAtHour: number;
}

export interface HistoryPoint {
  hourIndex: number;
  label: string;
  moisture: number;
  controlMoisture: number;
  irrigated: number;
  rainMm: number;
}

export interface NodeState {
  profile: CropProfile;
  sensors: SensorReadings;
  weather: WeatherForecast;
  power: PowerState;
  manualOverride: ManualOverride;
  sensorFault: boolean;
  totalWaterLiters: number;
  totalRainSavedLiters: number;
  moistureInBandHours: number;
  totalTrackedHours: number;
  packetsSent: number;
  packetsDelivered: number;
  lastRssi: number;
  lastSnr: number;
  lastDecision: EdgeDecision;
  history: HistoryPoint[];
}

export interface ControlPlotState {
  soilMoisture: number;
  totalWaterLiters: number;
  moistureInBandHours: number;
  totalTrackedHours: number;
  valveOpen: boolean;
  lastIrrigatedLiters: number;
  scheduleHours: number[];
}

export interface TelemetryLog {
  id: number;
  timeLabel: string;
  category: LogCategory;
  nodeId: string;
  message: string;
  buffered?: boolean;
}

export interface NetworkConfig {
  online: boolean;
  loraSpreadingFactor: number; // 7..12
  interferencePct: number; // 0..60
  offlineBuffer: Array<{ topic: string; payload: string; timeLabel: string }>;
  totalPacketsSent: number;
  totalPacketsDelivered: number;
  totalRetransmissions: number;
}

export interface PresetConfig {
  id: string;
  name: string;
  badge: string;
  badgeColor: 'emerald' | 'green' | 'blue' | 'amber' | 'red' | 'slate';
  description: string;
  nodeId: string;
  hourOfDay: number;
  online: boolean;
  interferencePct: number;
  loraSpreadingFactor: number;
  sensorFault: boolean;
  manualOverride: ManualOverride;
  batterySoc: number;
  sensors: Partial<SensorReadings>;
  weather: WeatherForecast;
}

export interface BenchmarkSeriesPoint {
  hour: number;
  day: string;
  edgeWaterL: number;
  timerWaterL: number;
  thresholdWaterL: number;
  edgeMoisture: number;
  timerMoisture: number;
  thresholdMoisture: number;
  batterySoc: number;
  rainMm: number;
}

export interface BenchmarkResult {
  days: number;
  hours: number;
  edgeWaterL: number;
  timerWaterL: number;
  thresholdWaterL: number;
  waterSavingsPct: number;
  waterSavingsVsThresholdPct: number;
  edgeStabilityPct: number;
  timerStabilityPct: number;
  thresholdStabilityPct: number;
  avgInferenceLatencyMs: number;
  batteryLifeDaysNoSolar: number;
  batteryLifeDaysSolar: number;
  minBatterySocPct: number;
  pdrPct: number;
  packetsSent: number;
  packetsDelivered: number;
  rmse3h: number;
  rmse6h: number;
  rainSkipCount: number;
  offlineHours: number;
  series: BenchmarkSeriesPoint[];
}

export interface SimulationState {
  hourIndex: number; // total simulated hours elapsed
  hourOfDay: number; // 0..23
  selectedNodeId: string;
  activePresetId: string | null;
  isCustomized: boolean;
  nodes: NodeState[];
  controlPlot: ControlPlotState;
  network: NetworkConfig;
  logs: TelemetryLog[];
  nextLogId: number;
}
