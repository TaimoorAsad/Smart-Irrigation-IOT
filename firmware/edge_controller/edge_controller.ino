/*
 * Predictive Smart Irrigation with Edge AI — Edge Controller & LoRa Gateway Firmware
 * Hardware: ESP32 + SX1278 LoRa + Relay/Solenoid Valve + YF-S201 Flow Meter
 * Features:
 *   - Receives multi-node LoRa telemetry & sends ACK
 *   - Runs quantized INT8 MLP (8->24->16->6) locally via model_data.h
 *   - Measures exact on-device inference latency via esp_timer_get_time() (< 100 ms target)
 *   - 3-Tier Fallback Decision Engine:
 *       Tier 1: Online Forecast-Aware Edge AI (fuses rain forecast over MQTT)
 *       Tier 2: Offline Local Edge AI (no internet, full neural inference on ESP32)
 *       Tier 3: Safe Threshold Fallback (if sensor fault/drift detected)
 *   - Wi-Fi + MQTT client (Mosquitto) with offline ring buffer and manual override
 */

#include <Arduino.h>
#include <SPI.h>
#include <LoRa.h>
#include <WiFi.h>
#include <PubSubClient.h>
#include <time.h>
#include "model_data.h"

// ---------- Network & Broker Config ----------
static const char* WIFI_SSID     = "FARM_GATEWAY_WIFI";
static const char* WIFI_PASSWORD = "CHANGE_ME";
static const char* MQTT_HOST     = "192.168.1.10";
static const int   MQTT_PORT     = 1883;
static const char* MQTT_CLIENT   = "esp32-edge-gateway-01";

// ---------- Pins ----------
#define PIN_LORA_SS       5
#define PIN_LORA_RST      14
#define PIN_LORA_DIO0     26
#define PIN_RELAY_VALVE   27
#define PIN_FLOW_SENSOR   33
#define LORA_FREQ_HZ      433E6
#define LORA_SPREADING    9

// ---------- Control & Crop Thresholds ----------
static const float TARGET_MIN_PCT       = 35.0f;
static const float TARGET_MAX_PCT       = 50.0f;
static const float SAFE_LOW_THRESHOLD   = 29.0f;
static const float RAIN_SKIP_PROB_MIN   = 0.55f;
static const float RAIN_SKIP_MM_MIN     = 3.0f;
static const float FLOW_PULSES_PER_L    = 450.0f; // YF-S201 Hall-effect flow sensor

// ---------- Offline MQTT Ring Buffer ----------
#define RING_CAP 32
static String g_offlineBuf[RING_CAP];
static int    g_bufHead = 0;
static int    g_bufCount = 0;

// ---------- Runtime State ----------
WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);

volatile uint32_t g_flowPulses = 0;
float g_totalLiters = 0.0f;
float g_rainProb    = 0.0f;
float g_rainMm      = 0.0f;
bool  g_valveOpen   = false;
uint32_t g_valveCloseAtMs = 0;
int   g_manualOverride = 0; // 0=AUTO, 1=FORCE_OPEN, -1=FORCE_CLOSE

void IRAM_ATTR onFlowPulse() {
  g_flowPulses++;
}

static void enqueueOffline(const String& payload) {
  int idx = (g_bufHead + g_bufCount) % RING_CAP;
  if (g_bufCount == RING_CAP) {
    g_bufHead = (g_bufHead + 1) % RING_CAP; // Drop oldest
  } else {
    g_bufCount++;
  }
  g_offlineBuf[idx] = payload;
}

static void flushOfflineBuffer() {
  while (g_bufCount > 0 && mqtt.connected()) {
    String msg = g_offlineBuf[g_bufHead];
    if (mqtt.publish("farm/gateway/buffered", msg.c_str())) {
      g_bufHead = (g_bufHead + 1) % RING_CAP;
      g_bufCount--;
    } else {
      break;
    }
  }
}

static void setValve(bool open, uint32_t durationSec = 0) {
  g_valveOpen = open;
  digitalWrite(PIN_RELAY_VALVE, open ? HIGH : LOW);
  g_valveCloseAtMs = (open && durationSec > 0) ? (millis() + durationSec * 1000UL) : 0;
}

static void onMqttMessage(char* topic, byte* payload, unsigned int len) {
  String msg;
  for (unsigned int i = 0; i < len; ++i) msg += (char)payload[i];
  String t(topic);

  if (t.endsWith("/weather")) {
    // Expected simple payload: "prob=0.80,mm=10.5"
    int pIdx = msg.indexOf("prob=");
    int mIdx = msg.indexOf("mm=");
    if (pIdx >= 0) g_rainProb = msg.substring(pIdx + 5).toFloat();
    if (mIdx >= 0) g_rainMm   = msg.substring(mIdx + 3).toFloat();
    Serial.printf("[MQTT] Weather update: rainProb=%.2f, rainMm=%.1f\n", g_rainProb, g_rainMm);
  } else if (t.endsWith("/command")) {
    if (msg.indexOf("OPEN") >= 0) {
      g_manualOverride = 1;
      setValve(true, 180);
    } else if (msg.indexOf("CLOSE") >= 0) {
      g_manualOverride = -1;
      setValve(false);
    } else {
      g_manualOverride = 0;
    }
    Serial.printf("[MQTT] Manual override set to %d\n", g_manualOverride);
  }
}

static float extractJsonFloat(const String& json, const char* key, float fallback) {
  String token = "\"" + String(key) + "\":";
  int idx = json.indexOf(token);
  if (idx < 0) return fallback;
  return json.substring(idx + token.length()).toFloat();
}

static void handleTelemetryPacket(const String& packet) {
  int nodeId     = (int)extractJsonFloat(packet, "id", 1);
  uint32_t seq   = (uint32_t)extractJsonFloat(packet, "seq", 0);
  float sm       = extractJsonFloat(packet, "sm", 40.0f);
  float st       = extractJsonFloat(packet, "st", 22.0f);
  float at       = extractJsonFloat(packet, "at", 26.0f);
  float rh       = extractJsonFloat(packet, "rh", 55.0f);
  float press    = extractJsonFloat(packet, "p", 1013.25f);
  float dr       = extractJsonFloat(packet, "dr", 0.0f);
  int   fault    = (int)extractJsonFloat(packet, "flt", 0);

  // Send immediate LoRa ACK
  String ack = "ACK:" + String(nodeId) + ":" + String(seq);
  LoRa.beginPacket();
  LoRa.print(ack);
  LoRa.endPacket();
  LoRa.receive();

  // Build 8-feature vector
  time_t now = time(nullptr);
  struct tm* ti = localtime(&now);
  int hour = ti ? ti->tm_hour : 12;
  float angle = 2.0f * PI * ((float)hour / 24.0f);
  float feats[MODEL_INPUT_DIM] = {
    sm, st, at, rh, press, dr, sinf(angle), cosf(angle)
  };

  // Run TinyML INT8 MLP & measure latency in microseconds
  float preds[MODEL_OUTPUT_DIM];
  int64_t t0 = esp_timer_get_time();
  edge_mlp_predict_int8(feats, preds);
  int64_t t1 = esp_timer_get_time();
  float latencyMs = (float)(t1 - t0) / 1000.0f;

  // 3-Tier Fallback Decision Engine
  bool online = (WiFi.status() == WL_CONNECTED && mqtt.connected());
  const char* mode = "ONLINE_FORECAST_AI";
  bool shouldIrrigate = false;
  float doseLiters = 0.0f;

  if (g_manualOverride == 1) {
    mode = "MANUAL_OVERRIDE";
    shouldIrrigate = true;
    doseLiters = 2.0f;
  } else if (g_manualOverride == -1) {
    mode = "MANUAL_OVERRIDE";
    shouldIrrigate = false;
  } else if (fault == 1) {
    mode = "SAFE_THRESHOLD_FALLBACK";
    if (sm < SAFE_LOW_THRESHOLD) {
      shouldIrrigate = true;
      doseLiters = 2.5f;
    }
  } else {
    float minPred6h = preds[0];
    for (int i = 1; i < MODEL_OUTPUT_DIM; ++i) {
      if (preds[i] < minPred6h) minPred6h = preds[i];
    }

    if (online) {
      mode = "ONLINE_FORECAST_AI";
      bool rainExpected = (g_rainProb >= RAIN_SKIP_PROB_MIN && g_rainMm >= RAIN_SKIP_MM_MIN);
      if (minPred6h < TARGET_MIN_PCT && !rainExpected) {
        shouldIrrigate = true;
        doseLiters = constrain((TARGET_MAX_PCT - 4.0f - sm) / 2.1f, 1.0f, 5.0f);
      }
    } else {
      mode = "OFFLINE_EDGE_AI";
      if (minPred6h < TARGET_MIN_PCT) {
        shouldIrrigate = true;
        doseLiters = constrain((TARGET_MAX_PCT - 4.0f - sm) / 2.1f, 1.0f, 4.5f);
      }
    }
  }

  if (shouldIrrigate) {
    uint32_t runSec = (uint32_t)(doseLiters * 18.0f); // ~3.3 L/min solenoid valve
    setValve(true, runSec);
  } else if (g_manualOverride != 1) {
    setValve(false);
  }

  char outMsg[340];
  snprintf(
      outMsg, sizeof(outMsg),
      "{\"node\":%d,\"mode\":\"%s\",\"sm\":%.2f,\"pred3h\":%.2f,\"pred6h\":%.2f,"
      "\"latency_ms\":%.3f,\"valve\":%d,\"dose_l\":%.2f,\"flow_total_l\":%.2f,\"online\":%d}",
      nodeId, mode, sm, preds[2], preds[5], latencyMs, shouldIrrigate ? 1 : 0,
      doseLiters, g_totalLiters, online ? 1 : 0);

  Serial.printf("[EDGE] %s\n", outMsg);

  String topic = "farm/node-" + String(nodeId) + "/decision";
  if (online) {
    mqtt.publish(topic.c_str(), outMsg);
    flushOfflineBuffer();
  } else {
    enqueueOffline(String(outMsg));
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_RELAY_VALVE, OUTPUT);
  digitalWrite(PIN_RELAY_VALVE, LOW);

  pinMode(PIN_FLOW_SENSOR, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(PIN_FLOW_SENSOR), onFlowPulse, RISING);

  LoRa.setPins(PIN_LORA_SS, PIN_LORA_RST, PIN_LORA_DIO0);
  if (LoRa.begin(LORA_FREQ_HZ)) {
    LoRa.setSpreadingFactor(LORA_SPREADING);
    LoRa.enableCrc();
    LoRa.receive();
    Serial.println("[LoRa] Gateway listening at 433 MHz");
  }

  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMqttMessage);
  configTime(0, 0, "pool.ntp.org");
}

void loop() {
  // Update measured flow volume from Hall-effect pulse counter
  noInterrupts();
  uint32_t pulses = g_flowPulses;
  g_flowPulses = 0;
  interrupts();
  if (pulses > 0) {
    g_totalLiters += (float)pulses / FLOW_PULSES_PER_L;
  }

  // Auto-shutoff solenoid valve when scheduled dose finishes
  if (g_valveOpen && g_valveCloseAtMs > 0 && millis() >= g_valveCloseAtMs) {
    setValve(false);
    Serial.println("[VALVE] Dose complete -> CLOSED");
  }

  // Non-blocking MQTT maintenance (Edge AI keeps working offline!)
  if (WiFi.status() == WL_CONNECTED) {
    if (!mqtt.connected()) {
      if (mqtt.connect(MQTT_CLIENT)) {
        mqtt.subscribe("farm/+/command");
        mqtt.subscribe("farm/gateway/weather");
        flushOfflineBuffer();
      }
    } else {
      mqtt.loop();
    }
  }

  // Handle incoming LoRa sensor packets
  int pktSize = LoRa.parsePacket();
  if (pktSize > 0) {
    String payload;
    while (LoRa.available()) payload += (char)LoRa.read();
    handleTelemetryPacket(payload);
  }
}
