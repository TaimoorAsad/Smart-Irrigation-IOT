/*
 * Predictive Smart Irrigation with Edge AI — Field Sensor Node Firmware
 * Hardware: ESP32 + Capacitive Soil Moisture + DS18B20 + BME280 + SX1278 LoRa
 * Features:
 *   - Median + Exponential Moving Average (EMA) filtering against sensor noise/drift
 *   - LoRa SX1278 packet framing with configurable Spreading Factor (SF7–SF12) & ACK retry
 *   - Adaptive ESP32 deep-sleep scheduling (5 / 15 / 30 / 60 min) based on dM/dt
 *   - Battery voltage divider monitoring for solar + Li-ion power management
 *
 * Course: Internet of Things (IoT) — Instructor: Dr. Fatima Abdullah
 * Team: Abdullah Ijaz (465756), Muhammad Abdullah (460195),
 *       Abd ur Rehman (453956), Mohammad Taimoor Asad (458118)
 */

#include <Arduino.h>
#include <Wire.h>
#include <SPI.h>
#include <LoRa.h>              // sandeepmistry/LoRa
#include <OneWire.h>
#include <DallasTemperature.h> // DS18B20
#include <Adafruit_BME280.h>   // BME280

// ---------- Node Configuration ----------
#define NODE_ID             1
#define CROP_NAME           "Wheat"
#define LORA_FREQ_HZ        433E6      // SX1278 433 MHz ISM band
#define LORA_SPREADING      9          // SF7..SF12 (higher = longer range, more airtime)
#define LORA_TX_POWER_DBM   17
#define LORA_MAX_RETRIES    2
#define LORA_ACK_TIMEOUT_MS 900

// ---------- Pin Assignments (ESP32) ----------
#define PIN_SOIL_ADC        34         // Capacitive soil moisture sensor (ADC1)
#define PIN_BATT_ADC        35         // Li-ion voltage divider (2:1)
#define PIN_DS18B20         4          // OneWire soil temperature
#define PIN_LORA_SS         5
#define PIN_LORA_RST        14
#define PIN_LORA_DIO0       26

// Capacitive sensor calibration values (adjust during Section 6 calibration)
static const int ADC_DRY_VALUE = 3200; // 0% volumetric reference in dry air
static const int ADC_WET_VALUE = 1350; // Saturated reference in water

// Persistent state across ESP32 deep-sleep cycles
RTC_DATA_ATTR uint32_t g_seq_num = 0;
RTC_DATA_ATTR float    g_prev_moisture = 40.0f;
RTC_DATA_ATTR float    g_ema_moisture  = 40.0f;
RTC_DATA_ATTR bool     g_initialized   = false;

OneWire oneWire(PIN_DS18B20);
DallasTemperature soilTempSensor(&oneWire);
Adafruit_BME280 bme;

static float readFilteredMoisture() {
  const int SAMPLES = 9;
  int buf[SAMPLES];
  for (int i = 0; i < SAMPLES; ++i) {
    buf[i] = analogRead(PIN_SOIL_ADC);
    delay(25);
  }
  // Insertion sort for median rejection of spikes
  for (int i = 1; i < SAMPLES; ++i) {
    int key = buf[i];
    int j = i - 1;
    while (j >= 0 && buf[j] > key) {
      buf[j + 1] = buf[j];
      j--;
    }
    buf[j + 1] = key;
  }
  int medianAdc = buf[SAMPLES / 2];
  float pct = 100.0f * (float)(ADC_DRY_VALUE - medianAdc) / (float)(ADC_DRY_VALUE - ADC_WET_VALUE);
  pct = constrain(pct, 0.0f, 100.0f);

  // Exponential moving average to damp high-frequency noise / drift
  if (!g_initialized) {
    g_ema_moisture = pct;
    g_prev_moisture = pct;
    g_initialized = true;
  } else {
    const float ALPHA = 0.35f;
    g_ema_moisture = ALPHA * pct + (1.0f - ALPHA) * g_ema_moisture;
  }
  return g_ema_moisture;
}

static float readBatteryVoltage() {
  int raw = analogRead(PIN_BATT_ADC);
  // 12-bit ADC, 3.3V ref, 2:1 resistor divider
  return ((float)raw / 4095.0f) * 3.3f * 2.0f;
}

static bool sendLoRaWithAck(const String& payload, uint32_t seq) {
  for (int attempt = 0; attempt <= LORA_MAX_RETRIES; ++attempt) {
    LoRa.beginPacket();
    LoRa.print(payload);
    LoRa.endPacket();

    uint32_t startMs = millis();
    LoRa.receive();
    while (millis() - startMs < LORA_ACK_TIMEOUT_MS) {
      int pktSize = LoRa.parsePacket();
      if (pktSize > 0) {
        String reply;
        while (LoRa.available()) {
          reply += (char)LoRa.read();
        }
        String expected = "ACK:" + String(NODE_ID) + ":" + String(seq);
        if (reply.startsWith(expected)) {
          Serial.printf("[LoRa] ACK received on attempt %d (RSSI=%d)\n", attempt + 1, LoRa.packetRssi());
          return true;
        }
      }
      delay(10);
    }
    Serial.printf("[LoRa] Timeout waiting ACK for seq=%lu (retry %d/%d)\n",
                  (unsigned long)seq, attempt + 1, LORA_MAX_RETRIES);
    delay(120 * (attempt + 1)); // Simple linear backoff
  }
  return false;
}

static uint32_t computeAdaptiveSleepMinutes(float ratePerHour, float battVolt, float moisture) {
  // Low battery protection always stretches sleep interval
  if (battVolt < 3.45f) return 60;

  float absRate = fabsf(ratePerHour);
  if (absRate >= 2.2f || moisture < 28.0f) return 5;  // Rapid drying or critical low
  if (absRate >= 1.2f) return 15;                     // Moderate change
  if (absRate >= 0.5f) return 30;                     // Normal diurnal drift
  return 60;                                          // Very stable -> maximize deep sleep
}

void setup() {
  Serial.begin(115200);
  delay(80);

  Wire.begin();
  analogReadResolution(12);

  soilTempSensor.begin();
  bool bmeOk = bme.begin(0x76);

  LoRa.setPins(PIN_LORA_SS, PIN_LORA_RST, PIN_LORA_DIO0);
  bool loraOk = LoRa.begin(LORA_FREQ_HZ);
  if (loraOk) {
    LoRa.setSpreadingFactor(LORA_SPREADING);
    LoRa.setTxPower(LORA_TX_POWER_DBM);
    LoRa.enableCrc();
  } else {
    Serial.println("[ERR] SX1278 LoRa init failed!");
  }

  // 1. Sample sensors with noise filtering
  float moisture = readFilteredMoisture();
  float rate1h   = moisture - g_prev_moisture;
  g_prev_moisture = moisture;

  soilTempSensor.requestTemperatures();
  float soilTemp = soilTempSensor.getTempCByIndex(0);
  bool faultFlag = (soilTemp < -40.0f || soilTemp > 85.0f || moisture <= 1.0f || moisture >= 99.0f);

  float airTemp  = bmeOk ? bme.readTemperature() : 25.0f;
  float airHum   = bmeOk ? bme.readHumidity() : 55.0f;
  float pressure = bmeOk ? (bme.readPressure() / 100.0f) : 1013.25f;
  float battVolt = readBatteryVoltage();

  // 2. Serialize compact JSON telemetry packet
  g_seq_num++;
  char json[220];
  snprintf(
      json, sizeof(json),
      "{\"id\":%d,\"seq\":%lu,\"crop\":\"%s\",\"sm\":%.2f,\"st\":%.2f,\"at\":%.2f,"
      "\"rh\":%.2f,\"p\":%.1f,\"dr\":%.2f,\"vb\":%.2f,\"sf\":%d,\"flt\":%d}",
      NODE_ID, (unsigned long)g_seq_num, CROP_NAME,
      moisture, soilTemp, airTemp, airHum, pressure, rate1h, battVolt,
      LORA_SPREADING, faultFlag ? 1 : 0);

  Serial.printf("[NODE-%d] Telemetry: %s\n", NODE_ID, json);

  // 3. Transmit via LoRa with retransmission
  if (loraOk) {
    bool delivered = sendLoRaWithAck(String(json), g_seq_num);
    if (!delivered) {
      Serial.println("[LoRa] Packet dropped after max retries.");
    }
    LoRa.sleep();
  }

  // 4. Adaptive deep-sleep scheduling to maximize battery life (>= 14 days target)
  uint32_t sleepMin = computeAdaptiveSleepMinutes(rate1h, battVolt, moisture);
  Serial.printf("[PWR] Adaptive deep sleep for %lu min (batt=%.2fV, dM/dt=%.2f%%/h)\n",
                (unsigned long)sleepMin, battVolt, rate1h);
  Serial.flush();

  uint64_t sleepUs = (uint64_t)sleepMin * 60ULL * 1000000ULL;
  esp_sleep_enable_timer_wakeup(sleepUs);
  esp_deep_sleep_start();
}

void loop() {
  // Never reached; ESP32 wakes from deep sleep and executes setup()
}
