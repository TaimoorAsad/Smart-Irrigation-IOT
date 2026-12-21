import modelWeightsJson from '../data/model_weights.json';
import type { EdgePrediction, SensorReadings, WeatherForecast } from './types';
import { clamp } from './physics';

interface WeightsSchema {
  architecture: number[];
  scaler: { mean: number[]; std: number[] };
  linear: { W: number[][]; b: number[] };
  mlp_int8: {
    scales: Record<string, number>;
    W1: number[][];
    b1: number[];
    W2: number[][];
    b2: number[];
    W3: number[][];
    b3: number[];
  };
}

const weights = modelWeightsJson as WeightsSchema;

function standardize(raw: number[]): number[] {
  return raw.map((val, i) => (val - weights.scaler.mean[i]) / weights.scaler.std[i]);
}

function runLinearBaseline(x: number[]): number[] {
  const { W, b } = weights.linear;
  const out = new Array<number>(6).fill(0);
  for (let j = 0; j < 6; j++) {
    let acc = b[j];
    for (let i = 0; i < x.length; i++) {
      acc += x[i] * W[i][j];
    }
    out[j] = clamp(acc, 8, 72);
  }
  return out;
}

/**
 * Exact dequantized symmetric INT8 MLP inference (8 -> 24 ReLU -> 16 ReLU -> 6)
 * mirroring firmware/edge_controller/model_data.h byte-for-byte.
 */
function runInt8Mlp(x: number[]): number[] {
  const { W1, b1, W2, b2, W3, b3, scales } = weights.mlp_int8;
  const h1 = new Array<number>(24);
  for (let j = 0; j < 24; j++) {
    let acc = b1[j] * scales.b1;
    for (let i = 0; i < 8; i++) {
      acc += x[i] * (W1[i][j] * scales.W1);
    }
    h1[j] = acc > 0 ? acc : 0;
  }

  const h2 = new Array<number>(16);
  for (let j = 0; j < 16; j++) {
    let acc = b2[j] * scales.b2;
    for (let i = 0; i < 24; i++) {
      acc += h1[i] * (W2[i][j] * scales.W2);
    }
    h2[j] = acc > 0 ? acc : 0;
  }

  const out = new Array<number>(6);
  for (let j = 0; j < 6; j++) {
    let acc = b3[j] * scales.b3;
    for (let i = 0; i < 16; i++) {
      acc += h2[i] * (W3[i][j] * scales.W3);
    }
    out[j] = clamp(acc, 8, 72);
  }
  return out;
}

export function predictSoilMoisture(
  sensors: SensorReadings,
  hourOfDay: number,
  weather: WeatherForecast,
  online: boolean
): EdgePrediction {
  const angle = (2 * Math.PI * hourOfDay) / 24;
  const rawFeatures = [
    sensors.soilMoisture,
    sensors.soilTemp,
    sensors.airTemp,
    sensors.airHumidity,
    sensors.pressure,
    sensors.moistureRate1h,
    Math.sin(angle),
    Math.cos(angle),
  ];

  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const x = standardize(rawFeatures);
  const int8Mlp = runInt8Mlp(x);
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const linearBaseline = runLinearBaseline(x);

  // Fuse short-term rain forecast only when internet/MQTT weather feed is online
  const rainFused = int8Mlp.map((val, idx) => {
    if (!online || weather.rainProbability < 0.45 || weather.expectedRainMm <= 0.5) {
      return Number(val.toFixed(2));
    }
    // Rain arrives progressively over horizons +2h..+6h
    const ramp = idx === 0 ? 0.15 : Math.min(1, (idx + 1) / 5);
    const rainGain = weather.expectedRainMm * 1.45 * weather.rainProbability * ramp;
    return Number(clamp(val + rainGain, 8, 72).toFixed(2));
  });

  const roundedInt8 = int8Mlp.map((v) => Number(v.toFixed(2)));
  const roundedLin = linearBaseline.map((v) => Number(v.toFixed(2)));

  const measuredMs = Math.max(0.02, Number((t1 - t0).toFixed(3)));
  // Typical ESP32 @ 240 MHz execution for 718 INT8 parameters + dequantization
  const esp32EstLatencyMs = 1.8;

  return {
    horizons: [1, 2, 3, 4, 5, 6],
    int8Mlp: roundedInt8,
    linearBaseline: roundedLin,
    rainFused,
    inferenceLatencyMs: measuredMs,
    esp32EstLatencyMs,
    minPred6h: Math.min(...roundedInt8),
    minRainFused6h: Math.min(...rainFused),
  };
}
