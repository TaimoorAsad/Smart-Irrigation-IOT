import type { NetworkConfig } from './types';
import { clamp } from './physics';

export interface LoRaTxResult {
  delivered: boolean;
  attempts: number;
  retransmissions: number;
  rssi: number;
  snr: number;
}

/**
 * Simulates SX1278 LoRa packet delivery with spreading factor coding gain,
 * ambient RF interference, and up to 2 ACK retransmissions (mirrors field_node.ino).
 */
export function simulateLoRaTransmission(
  config: NetworkConfig,
  rng: () => number = Math.random
): LoRaTxResult {
  const sf = config.loraSpreadingFactor;
  // Higher spreading factor gives stronger link budget against interference
  const sfAdvantage = (sf - 7) * 0.04;
  const baseFailProb = clamp((config.interferencePct / 100) * 0.85 - sfAdvantage, 0.005, 0.72);
  const maxAttempts = 3; // 1 initial + up to 2 retransmissions

  let delivered = false;
  let attempts = 0;
  for (let a = 1; a <= maxAttempts; a++) {
    attempts = a;
    if (rng() >= baseFailProb) {
      delivered = true;
      break;
    }
  }

  const rssi = Math.round(clamp(-68 - config.interferencePct * 0.65 - rng() * 14 + (sf - 7) * 1.5, -124, -48));
  const snr = Number(clamp(9.5 - config.interferencePct * 0.25 + (sf - 7) * 0.8 + (rng() - 0.5) * 3, -15, 13).toFixed(1));

  return {
    delivered,
    attempts,
    retransmissions: Math.max(0, attempts - 1),
    rssi,
    snr,
  };
}

export function getPdrPct(sent: number, delivered: number): number {
  if (sent <= 0) return 100;
  return Number(((delivered / sent) * 100).toFixed(1));
}
