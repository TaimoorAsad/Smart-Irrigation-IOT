# Predictive Smart Irrigation with Edge AI

Complete software implementation, TinyML training pipeline, ESP32 firmware, MQTT/Node-RED infrastructure, and interactive web-based IoT digital twin built from [IoT_Project_Proposal.docx](IoT_Project_Proposal.docx).

**Course:** Internet of Things (IoT) — **Instructor:** Dr. Fatima Abdullah  
**Submitted by:** Abdullah Ijaz (465756), Muhammad Abdullah (460195), Abd ur Rehman (453956), Mohammad Taimoor Asad (458118)

---

## What Has Been Implemented

1. **Synthetic FAO-56 Dataset & TinyML Pipeline (`ml/`, `dataset/`)**
   - `ml/generate_dataset.py` generates `dataset/soil_moisture_dataset.csv` (2,160 hourly rows across 3 crop nodes: Wheat, Tomato, Corn) with evapotranspiration, soil drainage, rain episodes, irrigation pulses, and `+1h..+6h` ground-truth moisture horizons.
   - `ml/train_models.py` trains and compares **Ridge Linear Regression (baseline)**, **FP32 MLP (8→24→16→6)**, and **Post-Training Symmetric INT8 Quantized MLP**, exporting:
     - `ml/artifacts/model_weights.json` (used live in the browser simulator)
     - `ml/artifacts/evaluation_report.json` (held-out test metrics & sample curves)
     - `firmware/edge_controller/model_data.h` (auto-generated C header for ESP32)
   - `ml/export_tflite_reference.py` documents the optional TensorFlow/Keras → TFLite Micro conversion workflow.

2. **ESP32 Firmware (`firmware/`)**
   - `firmware/field_node/field_node.ino`: Capacitive soil moisture (median + EMA noise filtering), DS18B20 soil temp, BME280 air temp/humidity/pressure, battery monitor, SX1278 LoRa transmission with ACK/retries, and adaptive deep sleep (`5/15/30/60 min`).
   - `firmware/edge_controller/edge_controller.ino`: LoRa gateway, on-device INT8 MLP inference via `model_data.h` with microsecond latency measurement, 3-tier fallback controller (`ONLINE_FORECAST_AI` → `OFFLINE_EDGE_AI` → `SAFE_THRESHOLD_FALLBACK`), solenoid valve relay + YF-S201 flow meter ISR, Wi-Fi/MQTT with offline ring buffer, and manual override commands.

3. **MQTT & Dashboard Infrastructure (`infra/`)**
   - `infra/mosquitto.conf`: Mosquitto MQTT v5.0 broker config (TCP `1883` + WebSockets `9001`).
   - `infra/node_red_flow.json`: Importable Node-RED dashboard flow subscribing to `farm/#` with live gauges, forecast charts, and manual valve override.

4. **Interactive IoT System Simulator (`simulator/`)**
   - React + TypeScript + Vite + Recharts digital twin running the **exact exported INT8 MLP weights** directly in the browser.
   - **6 one-click Scenario Presets**: Optimal Morning, Pre-Dry Heatwave (predictive watering), Dry Soil + Rain (forecast-aware skip), Internet Outage (offline Edge AI + MQTT buffer), Sensor Drift Fault (Tier-3 safe fallback), and Low Battery Mode (energy-aware 60 min deep sleep).
   - **Live Sensor & Network Sliders**: Adjust moisture, trend, soil/air temperature, humidity, pressure, solar irradiance, rain forecast, crop target min/max, battery SoC, online/offline connectivity, LoRa interference & SF7–SF12, sensor fault injection, and manual valve override (`Auto` / `Force Open` / `Force Close`).
   - **Evaluation & Accomplishments Tab**: Full Proposal Section 7 scorecard plus 14-day (336-hour) side-by-side field trial comparing Predictive Edge AI vs Reactive Threshold vs Timer-Based Control Plot.
   - **System Spec & Firmware Tab**: $110 hardware BOM, 10-week timeline, interactive Risks & Mitigations table, and complete deliverables index.

---

## Verified Model Results (Chronological 80/20 Test Split)

| Model | Overall RMSE | RMSE (+3h) | RMSE (+6h) | Overall MAE | R² | Size |
|---|---:|---:|---:|---:|---:|---:|
| Ridge Linear Regression (Baseline) | 1.172% | 1.043% | 1.580% | 0.888% | 0.9664 | 0.21 KB |
| Edge MLP 8-24-16-6 (FP32) | 0.845% | 0.780% | 1.094% | 0.638% | 0.9825 | 2.80 KB |
| **TinyML MLP 8-24-16-6 (INT8 Quantized)** | **0.853%** | **0.815%** | **1.084%** | **0.647%** | **0.9822** | **0.72 KB** |

Target from Proposal Section 7: **RMSE < 3.0% volumetric moisture** — **PASSED**.

---

## How to Run

### 1. Regenerate Dataset & Retrain TinyML Model (optional — artifacts are already included)
```powershell
python ml/generate_dataset.py
python ml/train_models.py
```

### 2. Run the Interactive IoT Simulator
```powershell
cd simulator
npm install
npm run dev
```
Then open the printed local URL (default `http://localhost:5173`).

### 3. Production Build
```powershell
cd simulator
npm run build
```

### 4. Local MQTT Broker (optional for hardware testing)
```powershell
mosquitto -c infra/mosquitto.conf -v
```
Import `infra/node_red_flow.json` into Node-RED to connect the companion dashboard.
