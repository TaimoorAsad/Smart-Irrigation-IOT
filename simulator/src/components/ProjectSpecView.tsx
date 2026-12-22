import { ArrowUpRight, CheckCircle2, FileCode2, ShieldCheck } from 'lucide-react';

interface ProjectSpecViewProps {
  onJumpToPreset: (presetId: string) => void;
}

const BOM_ITEMS = [
  { item: '2 to 3 ESP32 boards', purpose: 'Edge controller + field node MCUs', cost: 15 },
  { item: 'Soil, temp & humidity sensors', purpose: 'Capacitive soil moisture, DS18B20, BME280', cost: 20 },
  { item: 'LoRa modules (SX1278, 2–3×)', purpose: 'Long-range, low-power 433 MHz link', cost: 15 },
  { item: 'Relay, solenoid valve, flow meter', purpose: 'Water actuation & YF-S201 volume logging', cost: 20 },
  { item: 'Solar panel, Li-ion & charge ctrl', purpose: 'Autonomous off-grid power supply', cost: 25 },
  { item: 'Misc. (wiring, enclosure, tubing)', purpose: 'Weatherproofing & plumbing', cost: 15 },
];

const TIMELINE = [
  { week: '1', activity: 'Literature review, finalize requirements and components' },
  { week: '2', activity: 'Hardware procurement and sensor calibration' },
  { week: '3', activity: 'Node and gateway firmware, LoRa communication setup' },
  { week: '4', activity: 'Dashboard and MQTT pipeline (Mosquitto + Node-RED)' },
  { week: '5–6', activity: 'Data collection (2,160+ hourly telemetry rows)' },
  { week: '7', activity: 'Model training, INT8 quantization, and ESP32 deployment' },
  { week: '8', activity: 'Control logic integration and field testing' },
  { week: '9', activity: 'Evaluation & comparison with timer-based baseline' },
  { week: '10', activity: 'Final report, simulator demo, and presentation' },
];

const RISKS = [
  {
    risk: 'Sensor drift or noisy readings',
    mitigation: 'Median + EMA noise filtering, range check & Tier-3 safe threshold fallback.',
    presetId: 'sensor-fault',
    actionLabel: 'Simulate Fault',
  },
  {
    risk: 'Rural internet outage',
    mitigation: 'On-device ESP32 INT8 inference + 32-slot MQTT offline ring buffer.',
    presetId: 'offline-edge',
    actionLabel: 'Simulate Outage',
  },
  {
    risk: 'LoRa range or RF interference',
    mitigation: 'Adjustable Spreading Factor (SF7–SF12) + up to 2 ACK retransmissions.',
    presetId: 'sensor-fault',
    actionLabel: 'Test High Interference',
  },
  {
    risk: 'Power shortfall / cloudy days',
    mitigation: 'Adaptive deep sleep (5/15/30/60 min) + solar charging.',
    presetId: 'low-battery-drought',
    actionLabel: 'Simulate Low Battery',
  },
  {
    risk: 'Model too large for ESP32',
    mitigation: 'Symmetric INT8 quantization compresses 8→24→16→6 MLP to 0.72 KB.',
    presetId: 'pre-dry-heatwave',
    actionLabel: 'Run Edge AI Preset',
  },
];

const DELIVERABLES = [
  { path: 'dataset/soil_moisture_dataset.csv', desc: '2,160 hourly FAO-56-inspired rows across 3 crop nodes (Wheat, Tomato, Corn)' },
  { path: 'ml/generate_dataset.py', desc: 'Physics simulator generating sensor telemetry & no-rain +1h..+6h targets' },
  { path: 'ml/train_models.py', desc: 'Trains Ridge baseline, FP32 MLP, and symmetric INT8 quantized MLP' },
  { path: 'ml/export_tflite_reference.py', desc: 'Reference TensorFlow/Keras → TFLite Micro INT8 conversion script' },
  { path: 'ml/artifacts/model_weights.json', desc: 'Exported scaler, Linear & INT8 MLP weights consumed by live simulator' },
  { path: 'ml/artifacts/evaluation_report.json', desc: 'Chronological test-set metrics, R², RMSE/MAE & 48h comparison curves' },
  { path: 'firmware/field_node/field_node.ino', desc: 'ESP32 node firmware: median+EMA filter, DS18B20, BME280, LoRa ACK, deep sleep' },
  { path: 'firmware/edge_controller/edge_controller.ino', desc: 'ESP32 gateway: INT8 inference, 3-tier fallback, solenoid valve, flow ISR, MQTT buffer' },
  { path: 'firmware/edge_controller/model_data.h', desc: 'Auto-generated C header with INT8 weight arrays & edge_mlp_predict_int8()' },
  { path: 'infra/mosquitto.conf', desc: 'MQTT v5.0 Mosquitto broker configuration (TCP 1883 + WebSockets 9001)' },
  { path: 'infra/node_red_flow.json', desc: 'Importable Node-RED dashboard flow for gauges, forecast chart & manual override' },
  { path: 'simulator/', desc: 'Interactive React + TypeScript IoT Digital Twin web app running live INT8 model' },
];

export function ProjectSpecView({ onJumpToPreset }: ProjectSpecViewProps) {
  const totalCost = BOM_ITEMS.reduce((sum, i) => sum + i.cost, 0);

  return (
    <div className="col-stack">
      {/* Hardware BOM + Risks */}
      <div className="two-col-grid">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Hardware Bill of Materials &amp; Budget Estimate</h2>
              <p className="card-subtitle">Low-cost node design (~$110 total) vs commercial controllers ($400–$1,200+).</p>
            </div>
            <span className="badge emerald mono">Total ≈ ${totalCost} USD</span>
          </div>
          <div className="table-wrap"><table className="data-table">
            <thead>
              <tr>
                <th>Component</th>
                <th>Purpose</th>
                <th style={{ textAlign: 'right' }}>Cost (USD)</th>
              </tr>
            </thead>
            <tbody>
              {BOM_ITEMS.map((row) => (
                <tr key={row.item}>
                  <td style={{ fontWeight: 600 }}>{row.item}</td>
                  <td style={{ color: '#3a4434' }}>{row.purpose}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>${row.cost}</td>
                </tr>
              ))}
              <tr>
                <td colSpan={2} style={{ fontWeight: 700 }}>Estimated Total Prototype Cost</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: '#44691f' }}>${totalCost}</td>
              </tr>
            </tbody>
          </table></div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">
                <ShieldCheck size={16} color="#44691f" />
                Risks &amp; Mitigations (Interactive)
              </h2>
              <p className="card-subtitle">Jump directly into the Live Simulator to demonstrate each mitigation.</p>
            </div>
          </div>
          <div className="table-wrap"><table className="data-table">
            <thead>
              <tr>
                <th>Risk</th>
                <th>Implemented Mitigation</th>
                <th>Demo</th>
              </tr>
            </thead>
            <tbody>
              {RISKS.map((r) => (
                <tr key={r.risk}>
                  <td style={{ fontWeight: 600 }}>{r.risk}</td>
                  <td style={{ color: '#3a4434' }}>{r.mitigation}</td>
                  <td>
                    <button
                      type="button"
                      className="btn sm"
                      
                      onClick={() => onJumpToPreset(r.presetId)}
                    >
                      {r.actionLabel} <ArrowUpRight size={12} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>
      </div>

      {/* Deliverables & Timeline */}
      <div className="two-col-grid">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">
                <FileCode2 size={16} color="#44691f" />
                Implemented Project Files &amp; Firmware Artifacts
              </h2>
              <p className="card-subtitle">Everything proposed in the Word document has been implemented in this repository.</p>
            </div>
          </div>
          <div className="table-wrap"><table className="data-table">
            <thead>
              <tr>
                <th>File / Directory</th>
                <th>Role</th>
              </tr>
            </thead>
            <tbody>
              {DELIVERABLES.map((d) => (
                <tr key={d.path}>
                  <td className="mono" style={{ fontSize: 11.5, fontWeight: 600, color: '#44691f', whiteSpace: 'nowrap' }}>
                    {d.path}
                  </td>
                  <td style={{ color: '#3a4434' }}>{d.desc}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">10-Week Project Timeline (Completed)</h2>
              <p className="card-subtitle">All phases from Proposal Section 9 realized end-to-end.</p>
            </div>
            <span className="badge green">
              <CheckCircle2 size={12} /> 10/10 Weeks Delivered
            </span>
          </div>
          <div className="table-wrap"><table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 78 }}>Week</th>
                <th>Activity</th>
                <th style={{ width: 84 }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {TIMELINE.map((t) => (
                <tr key={t.week}>
                  <td className="mono" style={{ fontWeight: 700 }}>Week {t.week}</td>
                  <td>{t.activity}</td>
                  <td><span className="badge green">Done</span></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>
      </div>
    </div>
  );
}
