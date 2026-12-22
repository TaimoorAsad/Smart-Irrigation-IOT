# Predictive Smart Irrigation with Edge AI

An end-to-end IoT system that decides **when and how much to water a crop before the soil gets too dry**, by forecasting soil moisture on a microcontroller instead of reacting to a threshold or a timer.

It includes the TinyML training pipeline, ESP32 firmware, MQTT/Node-RED infrastructure, and an interactive browser-based digital twin that runs the exact exported INT8 model.

![Simulator: Pre-Dry Heatwave scenario](docs/simulator.png)

**Course:** Internet of Things (IoT) · **Instructor:** Dr. Fatima Abdullah
**Team:** Abdullah Ijaz (465756), Muhammad Abdullah (460195), Abd ur Rehman (453956), Mohammad Taimoor Asad (458118)
**Based on:** [IoT_Project_Proposal.docx](IoT_Project_Proposal.docx)

---

## How it works

```mermaid
flowchart LR
    subgraph Field["Field nodes (x3)"]
        S["Soil moisture · soil temp<br/>air temp / humidity / pressure"] --> N["ESP32 node<br/>median + EMA filter<br/>adaptive deep sleep"]
    end
    N -- "LoRa SX1278<br/>433 MHz · SF7–SF12 · ACK + retry" --> G
    subgraph Edge["Edge controller (ESP32)"]
        G["LoRa gateway"] --> M["INT8 MLP 8→24→16→6<br/>+1h … +6h moisture forecast"]
        M --> D{"3-tier decision"}
        D --> V["Solenoid valve<br/>+ flow meter"]
    end
    G -- "Wi-Fi · MQTT" --> B["Mosquitto broker"]
    B --> R["Node-RED dashboard"]
    W["Weather forecast"] -.-> M
```

The controller degrades gracefully instead of failing:

| Tier | Mode | When |
|---|---|---|
| 1 | `ONLINE_FORECAST_AI` | Internet up: INT8 forecast fused with the rain forecast (skips watering when rain is likely) |
| 2 | `OFFLINE_EDGE_AI` | Internet down: same on-device model, messages buffered in a 32-slot MQTT ring buffer |
| 3 | `SAFE_THRESHOLD_FALLBACK` | Sensor fault or implausible reading: simple safe threshold |

A manual `AUTO / OPEN / CLOSE` override over MQTT takes priority over all tiers.

---

## Results

Chronological 80/20 test split of 2,160 hourly rows across three crops.

| Model | Overall RMSE | RMSE +3h | RMSE +6h | MAE | R² | Size |
|---|---:|---:|---:|---:|---:|---:|
| Ridge Linear Regression (baseline) | 1.172% | 1.043% | 1.580% | 0.888% | 0.9664 | 0.21 KB |
| MLP 8-24-16-6 (FP32) | 0.845% | 0.780% | 1.094% | 0.638% | 0.9825 | 2.80 KB |
| **MLP 8-24-16-6 (INT8 quantized)** | **0.853%** | **0.815%** | **1.084%** | **0.647%** | **0.9822** | **0.72 KB** |

The proposal target was **RMSE < 3.0%** volumetric moisture, which the model meets. Quantizing to INT8 shrinks the model about 3.9× with negligible accuracy loss. The simulator also runs a 14-day side-by-side trial of Edge AI against a reactive threshold and a fixed timer.

---

## The simulator

A React digital twin of the whole system that runs the real quantized weights in the browser. No backend is needed.

![Simulator on mobile](docs/simulator-mobile.png)

- **Live field view:** an animated soil cross-section where the water level tracks moisture against the crop's target band. The plant droops or recovers with stress, the sun and moon follow the clock, and the sky changes with weather. Rain, heat shimmer, valve flow, LoRa packets and the gateway's MQTT link all show their state.
- **Six scenario presets:** Optimal Morning, Pre-Dry Heatwave (predictive watering), Dry Soil + Rain (forecast-aware skip), Internet Outage (offline AI + buffering), Sensor Drift Fault (safe fallback) and Low Battery Mode (energy-aware sleep).
- **Full control deck:** moisture, trend, soil/air temperature, humidity, pressure, solar irradiance, rain probability and amount, crop target range, battery, internet on/off, LoRa interference and spreading factor, fault injection, and manual valve override.
- **Decision and forecast panel:** the current action and reason, the active control tier, a 6-hour forecast chart (INT8 MLP vs linear baseline vs rain-fused), and KPIs for water used vs timer, in-band time and edge inference speed.
- **Live telemetry log** (LoRa / MQTT / EDGE / BUF) with filters.
- **Results & Metrics tab:** the Proposal Section 7 scorecard and the 14-day field trial.
- **System Spec tab:** hardware BOM (about $110), timeline, and risks, each with a one-click demo that jumps to the matching scenario.
- **Responsive:** three-column layout on desktop, two on tablets, and a single column with a bottom navigation bar on phones.

---

## Quick start

**Run the simulator** (Node 18+):

```bash
cd simulator
npm install
npm run dev        # http://localhost:5173
```

```bash
npm run build      # type-check + production build → simulator/dist
```

**Retrain the model** (optional, since the artifacts are already committed; needs Python 3 with NumPy and pandas):

```bash
python ml/generate_dataset.py   # → dataset/soil_moisture_dataset.csv
python ml/train_models.py       # → ml/artifacts/*.json + firmware/edge_controller/model_data.h
```

**Run the MQTT broker and dashboard** (optional, for hardware tests):

```bash
mosquitto -c infra/mosquitto.conf -v
```

Then import `infra/node_red_flow.json` into Node-RED.

### Deploy the simulator (Vercel)

It's a static Vite app. Import the repository and set:

| Setting | Value |
|---|---|
| Root Directory | `simulator` |
| Framework Preset | Vite |
| Build / Output | `npm run build` / `dist` (defaults) |

---

## Repository layout

```
.
├── ml/                     Dataset generator, model training, TFLite reference export
│   └── artifacts/          Exported weights + evaluation report (consumed by the simulator)
├── dataset/                Generated hourly telemetry (2,160 rows, 3 crops)
├── firmware/
│   ├── field_node/         ESP32 sensor node: filtering, LoRa ACK/retry, deep sleep
│   └── edge_controller/    ESP32 gateway: INT8 inference, 3-tier control, valve, MQTT
├── infra/                  Mosquitto config + Node-RED flow
├── simulator/              React + TypeScript digital twin
│   └── src/
│       ├── engine/         Physics, INT8 MLP, LoRa/network model, simulation loop
│       ├── components/     Field scene, control deck, decision panel, charts, console
│       └── ui/             Shared primitives (slider, press button, animated number, toasts)
└── docs/                   README screenshots
```

### Stack

- **ML:** Python, NumPy, pandas, a FAO-56-inspired moisture model, symmetric post-training INT8 quantization
- **Firmware:** Arduino C++ on ESP32; SX1278 LoRa; DS18B20, BME280 and capacitive soil sensors; YF-S201 flow meter
- **Messaging:** MQTT 5 (Mosquitto, TCP 1883 + WebSockets 9001), Node-RED
- **Simulator:** React 18, TypeScript, Vite, Recharts, Lucide icons; Fraunces, Instrument Sans and Geist Mono (bundled locally)

### MQTT topics

| Topic | Purpose |
|---|---|
| `farm/<node>/decision` | Controller decision published per node |
| `farm/<node>/command` | Manual override: `AUTO`, `OPEN`, `CLOSE` |
| `farm/gateway/weather` | Rain forecast input |
| `farm/gateway/buffered` | Offline-buffer flush notices |
