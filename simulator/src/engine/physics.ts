import type { CropProfile, PowerState, SensorReadings } from './types';

export const CROP_PROFILES: CropProfile[] = [
  {
    nodeId: 'NODE-1',
    name: 'Node 1 — Wheat Plot',
    crop: 'Wheat',
    kc: 0.9,
    targetMin: 32,
    targetMax: 48,
    fieldCapacity: 52,
    wiltingPoint: 14,
    safeThreshold: 27,
    baseMoisture: 41,
  },
  {
    nodeId: 'NODE-2',
    name: 'Node 2 — Tomato Plot',
    crop: 'Tomato',
    kc: 1.15,
    targetMin: 40,
    targetMax: 58,
    fieldCapacity: 60,
    wiltingPoint: 18,
    safeThreshold: 34,
    baseMoisture: 47,
  },
  {
    nodeId: 'NODE-3',
    name: 'Node 3 — Corn Plot',
    crop: 'Corn',
    kc: 1.05,
    targetMin: 35,
    targetMax: 52,
    fieldCapacity: 55,
    wiltingPoint: 16,
    safeThreshold: 29,
    baseMoisture: 43,
  },
];

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function saturationVaporPressure(tempC: number): number {
  return 0.6108 * Math.exp((17.27 * tempC) / (tempC + 237.3));
}

export function solarIrradianceWm2(hour: number, cloudFactor: number): number {
  if (hour >= 6 && hour <= 18) {
    const angle = (Math.PI * (hour - 6)) / 12;
    const clearSky = 920 * Math.pow(Math.sin(angle), 1.35);
    return Math.max(0, clearSky * (1 - 0.65 * clamp(cloudFactor, 0, 1)));
  }
  return 0;
}

/**
 * Matches ml/generate_dataset.py FAO-56-inspired hourly moisture loss (%).
 */
export function evapotranspirationLoss(
  moisture: number,
  soilTemp: number,
  airTemp: number,
  airHumidity: number,
  pressure: number,
  solarWm2: number,
  kc: number,
  wiltingPoint: number
): number {
  const es = saturationVaporPressure(airTemp);
  const ea = es * clamp(airHumidity / 100, 0.05, 1.0);
  const vpd = Math.max(0, es - ea);

  const pressureFactor = 1.0 + (1013.25 - pressure) * 0.004;
  const thermalFactor = 1.0 + Math.max(0, soilTemp - 15.0) * 0.028;
  const radTerm = (solarWm2 / 900.0) * 0.65;
  const vpdTerm = Math.pow(vpd, 1.15) * 0.42;
  const baseEt = 0.14;

  const avail = clamp((moisture - wiltingPoint) / 38.0, 0, 1);
  const stress = 0.28 + 0.72 * Math.sqrt(avail);

  return Math.max(0.03, (baseEt + radTerm + vpdTerm) * kc * pressureFactor * thermalFactor * stress);
}

export function gravityDrainage(moisture: number, fieldCapacity: number): number {
  if (moisture > fieldCapacity - 4.0) {
    const excess = moisture - (fieldCapacity - 4.0);
    return 0.09 * Math.pow(excess, 1.25);
  }
  return 0;
}

export function stepSoilMoisture(
  sensors: SensorReadings,
  profile: CropProfile,
  rainMm = 0,
  irrigatedLiters = 0
): number {
  const et = evapotranspirationLoss(
    sensors.soilMoisture,
    sensors.soilTemp,
    sensors.airTemp,
    sensors.airHumidity,
    sensors.pressure,
    sensors.solarIrradiance,
    profile.kc,
    profile.wiltingPoint
  );
  const drain = gravityDrainage(sensors.soilMoisture, profile.fieldCapacity);
  const rainGain = rainMm * 1.45;
  const irrigGain = irrigatedLiters * 2.1;
  return clamp(sensors.soilMoisture - et - drain + rainGain + irrigGain, 8, 72);
}

/**
 * Adaptive ESP32 deep-sleep scheduling (mirrors firmware/field_node/field_node.ino).
 */
export function computeAdaptiveSleepMinutes(
  moistureRate1h: number,
  batterySoc: number,
  moisture: number,
  targetMin: number
): number {
  if (batterySoc < 25) return 60;
  const absRate = Math.abs(moistureRate1h);
  if (absRate >= 2.2 || moisture < targetMin - 3) return 5;
  if (absRate >= 1.2) return 15;
  if (absRate >= 0.5) return 30;
  return 60;
}

/**
 * Energy model for ESP32 + SX1278 LoRa + 2600 mAh Li-ion + 5V/1.2W solar panel.
 * Deep sleep current ~0.12 mA (120 µA incl. regulator/sensor quiescence),
 * active sense + LoRa TX + TinyML burst ~115 mA for ~1.8 s per wake cycle.
 */
export function computePowerState(
  prevSoc: number,
  sleepMinutes: number,
  solarIrradiance: number,
  spreadingFactor: number,
  valveActive: boolean,
  advanceHours = 0
): PowerState {
  const BATTERY_CAPACITY_MAH = 2600;
  const DEEP_SLEEP_MA = 0.14;
  // Higher spreading factor increases LoRa TX airtime slightly
  const sfAirtimeBonus = (spreadingFactor - 7) * 0.25;
  const activeSecPerCycle = 1.8 + sfAirtimeBonus;
  const ACTIVE_MA = 115;

  const wakesPerHour = 60 / sleepMinutes;
  const activeHoursFraction = (wakesPerHour * activeSecPerCycle) / 3600;
  // Relay coil pulse when valve triggers is short (~0.3 mA amortized)
  const valveAmortizedMa = valveActive ? 1.1 : 0.0;
  const avgCurrentMa = DEEP_SLEEP_MA * (1 - activeHoursFraction) + ACTIVE_MA * activeHoursFraction + valveAmortizedMa;

  // Small solar panel delivers ~0–65 mA average charging depending on irradiance
  const solarChargeMa = clamp((solarIrradiance / 850) * 58, 0, 72);
  const netCurrentMa = solarChargeMa - avgCurrentMa;

  let nextSoc = prevSoc;
  if (advanceHours > 0) {
    const deltaMah = netCurrentMa * advanceHours;
    nextSoc = clamp(prevSoc + (deltaMah / BATTERY_CAPACITY_MAH) * 100, 5, 100);
  }

  const remainingMah = (nextSoc / 100) * BATTERY_CAPACITY_MAH;
  const estimatedDaysNoSolar = remainingMah / Math.max(avgCurrentMa, 0.1) / 24;
  const dailySolarGainMah = Math.max(0, solarChargeMa * 5.5); // effective sun-hours equiv
  const effectiveDailyNetBurn = avgCurrentMa * 24 - dailySolarGainMah * 0.35;
  const estimatedDaysWithSolar =
    effectiveDailyNetBurn <= 0 ? 365 : remainingMah / effectiveDailyNetBurn;

  // Realistic single-cell Li-ion OCV mapping
  const batteryVoltage = 3.25 + (nextSoc / 100) * 0.92;

  return {
    batterySoc: Number(nextSoc.toFixed(1)),
    batteryVoltage: Number(batteryVoltage.toFixed(2)),
    sleepMinutes,
    avgCurrentMa: Number(avgCurrentMa.toFixed(2)),
    solarChargeMa: Number(solarChargeMa.toFixed(1)),
    netCurrentMa: Number(netCurrentMa.toFixed(2)),
    estimatedDaysNoSolar: Number(Math.min(999, estimatedDaysNoSolar).toFixed(1)),
    estimatedDaysWithSolar: Number(Math.min(365, estimatedDaysWithSolar).toFixed(1)),
  };
}
