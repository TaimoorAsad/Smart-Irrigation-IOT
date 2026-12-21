"""
Train and compare soil moisture forecasting models on dataset/soil_moisture_dataset.csv:
  1. Baseline Ridge Linear Regression (closed-form normal equations)
  2. 2-Hidden-Layer MLP (8 -> 24 -> 16 -> 6, ReLU) trained with NumPy Adam
  3. Post-Training Symmetric INT8 Quantized MLP for ESP32 Edge AI deployment

Exports:
  - ml/artifacts/model_weights.json
  - ml/artifacts/evaluation_report.json
  - firmware/edge_controller/model_data.h
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
DATASET_CSV = ROOT / "dataset" / "soil_moisture_dataset.csv"
ARTIFACTS_DIR = ROOT / "ml" / "artifacts"
HEADER_PATH = ROOT / "firmware" / "edge_controller" / "model_data.h"

FEATURE_NAMES = [
    "soil_moisture",
    "soil_temp",
    "air_temp",
    "air_humidity",
    "pressure",
    "moisture_rate_1h",
    "sin_hour",
    "cos_hour",
]
TARGET_COLS = [f"target_m_{h}h" for h in range(1, 7)]


def build_features(df: pd.DataFrame) -> np.ndarray:
    angle = 2.0 * math.pi * df["hour"].to_numpy(dtype=np.float64) / 24.0
    feats = np.column_stack(
        [
            df["soil_moisture"].to_numpy(dtype=np.float64),
            df["soil_temp"].to_numpy(dtype=np.float64),
            df["air_temp"].to_numpy(dtype=np.float64),
            df["air_humidity"].to_numpy(dtype=np.float64),
            df["pressure"].to_numpy(dtype=np.float64),
            df["moisture_rate_1h"].to_numpy(dtype=np.float64),
            np.sin(angle),
            np.cos(angle),
        ]
    )
    return feats


def fit_ridge_linear(X_train: np.ndarray, Y_train: np.ndarray, alpha: float = 1.5) -> tuple[np.ndarray, np.ndarray]:
    n, d = X_train.shape
    X_aug = np.hstack([X_train, np.ones((n, 1))])
    reg = alpha * np.eye(d + 1)
    reg[-1, -1] = 0.0  # Do not regularize bias
    theta = np.linalg.solve(X_aug.T @ X_aug + reg, X_aug.T @ Y_train)
    return theta[:-1], theta[-1]


def predict_linear(X: np.ndarray, W: np.ndarray, b: np.ndarray) -> np.ndarray:
    return X @ W + b


def relu(x: np.ndarray) -> np.ndarray:
    return np.maximum(0.0, x)


def train_mlp_adam(
    X_train: np.ndarray,
    Y_train: np.ndarray,
    X_val: np.ndarray,
    Y_val: np.ndarray,
    h1: int = 24,
    h2: int = 16,
    epochs: int = 420,
    batch_size: int = 64,
    lr: float = 0.008,
    seed: int = 7,
) -> dict[str, np.ndarray]:
    rng = np.random.default_rng(seed)
    n, d_in = X_train.shape
    d_out = Y_train.shape[1]

    # Standardize targets internally for smooth optimization & fold back into W3/b3
    y_mean = Y_train.mean(axis=0)
    y_std = Y_train.std(axis=0) + 1e-8
    Yt = (Y_train - y_mean) / y_std
    Yv = (Y_val - y_mean) / y_std

    # He initialization
    params = {
        "W1": rng.normal(0.0, math.sqrt(2.0 / d_in), (d_in, h1)),
        "b1": np.zeros(h1),
        "W2": rng.normal(0.0, math.sqrt(2.0 / h1), (h1, h2)),
        "b2": np.zeros(h2),
        "W3": rng.normal(0.0, math.sqrt(2.0 / h2), (h2, d_out)),
        "b3": np.zeros(d_out),
    }

    m = {k: np.zeros_like(v) for k, v in params.items()}
    v = {k: np.zeros_like(v) for k, v in params.items()}
    beta1, beta2, eps = 0.9, 0.999, 1e-8
    weight_decay = 1e-4
    step = 0

    best_val = float("inf")
    best_params = {k: val.copy() for k, val in params.items()}

    for epoch in range(1, epochs + 1):
        perm = rng.permutation(n)
        # Cosine learning rate decay
        curr_lr = lr * 0.5 * (1.0 + math.cos(math.pi * epoch / epochs))
        curr_lr = max(curr_lr, lr * 0.04)

        for start in range(0, n, batch_size):
            idx = perm[start : start + batch_size]
            xb = X_train[idx]
            yb = Yt[idx]
            bs = float(len(idx))

            # Forward
            z1 = xb @ params["W1"] + params["b1"]
            a1 = relu(z1)
            z2 = a1 @ params["W2"] + params["b2"]
            a2 = relu(z2)
            out = a2 @ params["W3"] + params["b3"]

            # MSE loss gradient
            d_out_grad = (2.0 / bs) * (out - yb)
            grads = {
                "W3": a2.T @ d_out_grad + weight_decay * params["W3"],
                "b3": d_out_grad.sum(axis=0),
            }
            da2 = d_out_grad @ params["W3"].T
            dz2 = da2 * (z2 > 0.0)
            grads["W2"] = a1.T @ dz2 + weight_decay * params["W2"]
            grads["b2"] = dz2.sum(axis=0)
            da1 = dz2 @ params["W2"].T
            dz1 = da1 * (z1 > 0.0)
            grads["W1"] = xb.T @ dz1 + weight_decay * params["W1"]
            grads["b1"] = dz1.sum(axis=0)

            step += 1
            for k in params:
                m[k] = beta1 * m[k] + (1.0 - beta1) * grads[k]
                v[k] = beta2 * v[k] + (1.0 - beta2) * (grads[k] ** 2)
                m_hat = m[k] / (1.0 - beta1 ** step)
                v_hat = v[k] / (1.0 - beta2 ** step)
                params[k] -= curr_lr * m_hat / (np.sqrt(v_hat) + eps)

        if epoch % 10 == 0 or epoch == epochs:
            val_pred = relu(relu(X_val @ params["W1"] + params["b1"]) @ params["W2"] + params["b2"]) @ params["W3"] + params["b3"]
            val_mse = float(np.mean((val_pred - Yv) ** 2))
            if val_mse < best_val:
                best_val = val_mse
                best_params = {k: val.copy() for k, val in params.items()}

    # Fold output standardization into W3 and b3 for minimal edge inference math
    best_params["W3"] = best_params["W3"] * y_std[None, :]
    best_params["b3"] = best_params["b3"] * y_std + y_mean
    return best_params


def predict_mlp_fp32(X: np.ndarray, params: dict[str, np.ndarray]) -> np.ndarray:
    a1 = relu(X @ params["W1"] + params["b1"])
    a2 = relu(a1 @ params["W2"] + params["b2"])
    return a2 @ params["W3"] + params["b3"]


def quantize_symmetric_int8(arr: np.ndarray) -> tuple[np.ndarray, float]:
    max_abs = float(np.max(np.abs(arr)))
    scale = max(max_abs / 127.0, 1e-12)
    q = np.clip(np.round(arr / scale), -127, 127).astype(np.int8)
    return q, scale


def quantize_model_int8(params: dict[str, np.ndarray]) -> tuple[dict[str, np.ndarray], dict[str, float]]:
    q_params: dict[str, np.ndarray] = {}
    scales: dict[str, float] = {}
    for k, val in params.items():
        q, sc = quantize_symmetric_int8(val)
        q_params[k] = q
        scales[k] = sc
    return q_params, scales


def predict_mlp_int8(
    X: np.ndarray,
    q_params: dict[str, np.ndarray],
    scales: dict[str, float],
) -> np.ndarray:
    deq = {k: q_params[k].astype(np.float64) * scales[k] for k in q_params}
    return predict_mlp_fp32(X, deq)


def compute_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict:
    err = y_pred - y_true
    rmse_per_h = np.sqrt(np.mean(err ** 2, axis=0))
    mae_per_h = np.mean(np.abs(err), axis=0)
    ss_res = np.sum(err ** 2)
    ss_tot = np.sum((y_true - y_true.mean(axis=0)) ** 2)
    r2 = float(1.0 - ss_res / max(ss_tot, 1e-12))
    return {
        "overall_rmse": round(float(np.sqrt(np.mean(err ** 2))), 4),
        "overall_mae": round(float(np.mean(np.abs(err))), 4),
        "rmse_3h": round(float(rmse_per_h[2]), 4),
        "rmse_6h": round(float(rmse_per_h[5]), 4),
        "mae_3h": round(float(mae_per_h[2]), 4),
        "mae_6h": round(float(mae_per_h[5]), 4),
        "r2": round(r2, 4),
        "rmse_by_horizon": [round(float(x), 4) for x in rmse_per_h],
        "mae_by_horizon": [round(float(x), 4) for x in mae_per_h],
    }


def format_c_array_int8(name: str, arr: np.ndarray, per_line: int = 16) -> str:
    flat = arr.flatten().tolist()
    lines = [f"static const int8_t {name}[{len(flat)}] = {{"]
    for i in range(0, len(flat), per_line):
        chunk = ", ".join(str(int(v)) for v in flat[i : i + per_line])
        comma = "," if i + per_line < len(flat) else ""
        lines.append(f"  {chunk}{comma}")
    lines.append("};")
    return "\n".join(lines)


def format_c_array_float(name: str, arr: np.ndarray) -> str:
    vals = ", ".join(f"{float(v):.6f}f" for v in arr.flatten())
    return f"static const float {name}[{arr.size}] = {{ {vals} }};"


def write_c_header(
    scaler_mean: np.ndarray,
    scaler_std: np.ndarray,
    q_params: dict[str, np.ndarray],
    scales: dict[str, float],
    metrics: dict,
) -> None:
    HEADER_PATH.parent.mkdir(parents=True, exist_ok=True)
    param_count = sum(int(v.size) for v in q_params.values())
    content = f"""/*
 * Auto-generated by ml/train_models.py
 * Predictive Smart Irrigation with Edge AI — INT8 Quantized MLP
 *
 * Architecture: 8 -> 24 (ReLU) -> 16 (ReLU) -> 6 (Linear)
 * Total parameters: {param_count} ({param_count} bytes in INT8 + 6 float scales)
 * Test RMSE (+3h): {metrics['rmse_3h']}% | (+6h): {metrics['rmse_6h']}% | Overall: {metrics['overall_rmse']}%
 */

#ifndef MODEL_DATA_H
#define MODEL_DATA_H

#include <stdint.h>
#include <math.h>

#define MODEL_INPUT_DIM   8
#define MODEL_HIDDEN1_DIM 24
#define MODEL_HIDDEN2_DIM 16
#define MODEL_OUTPUT_DIM  6
#define MODEL_PARAM_COUNT {param_count}

// Feature order:
// [0] soil_moisture (%), [1] soil_temp (C), [2] air_temp (C), [3] air_humidity (%),
// [4] pressure (hPa), [5] moisture_rate_1h (%/h), [6] sin(2*pi*hour/24), [7] cos(2*pi*hour/24)
{format_c_array_float("FEATURE_MEAN", scaler_mean)}
{format_c_array_float("FEATURE_STD", scaler_std)}

// Dequantization scales (symmetric per-tensor INT8)
static const float SCALE_W1 = {scales['W1']:.8f}f;
static const float SCALE_B1 = {scales['b1']:.8f}f;
static const float SCALE_W2 = {scales['W2']:.8f}f;
static const float SCALE_B2 = {scales['b2']:.8f}f;
static const float SCALE_W3 = {scales['W3']:.8f}f;
static const float SCALE_B3 = {scales['b3']:.8f}f;

{format_c_array_int8("W1_INT8", q_params['W1'])}
{format_c_array_int8("B1_INT8", q_params['b1'])}
{format_c_array_int8("W2_INT8", q_params['W2'])}
{format_c_array_int8("B2_INT8", q_params['b2'])}
{format_c_array_int8("W3_INT8", q_params['W3'])}
{format_c_array_int8("B3_INT8", q_params['b3'])}

static inline void edge_mlp_predict_int8(const float raw_features[MODEL_INPUT_DIM],
                                         float out_predictions[MODEL_OUTPUT_DIM]) {{
  float x[MODEL_INPUT_DIM];
  for (int i = 0; i < MODEL_INPUT_DIM; ++i) {{
    x[i] = (raw_features[i] - FEATURE_MEAN[i]) / FEATURE_STD[i];
  }}

  float h1[MODEL_HIDDEN1_DIM];
  for (int j = 0; j < MODEL_HIDDEN1_DIM; ++j) {{
    float acc = (float)B1_INT8[j] * SCALE_B1;
    for (int i = 0; i < MODEL_INPUT_DIM; ++i) {{
      acc += x[i] * ((float)W1_INT8[i * MODEL_HIDDEN1_DIM + j] * SCALE_W1);
    }}
    h1[j] = (acc > 0.0f) ? acc : 0.0f;
  }}

  float h2[MODEL_HIDDEN2_DIM];
  for (int j = 0; j < MODEL_HIDDEN2_DIM; ++j) {{
    float acc = (float)B2_INT8[j] * SCALE_B2;
    for (int i = 0; i < MODEL_HIDDEN1_DIM; ++i) {{
      acc += h1[i] * ((float)W2_INT8[i * MODEL_HIDDEN2_DIM + j] * SCALE_W2);
    }}
    h2[j] = (acc > 0.0f) ? acc : 0.0f;
  }}

  for (int j = 0; j < MODEL_OUTPUT_DIM; ++j) {{
    float acc = (float)B3_INT8[j] * SCALE_B3;
    for (int i = 0; i < MODEL_HIDDEN2_DIM; ++i) {{
      acc += h2[i] * ((float)W3_INT8[i * MODEL_OUTPUT_DIM + j] * SCALE_W3);
    }}
    if (acc < 8.0f) acc = 8.0f;
    if (acc > 72.0f) acc = 72.0f;
    out_predictions[j] = acc;
  }}
}}

#endif // MODEL_DATA_H
"""
    HEADER_PATH.write_text(content, encoding="utf-8")


def main() -> None:
    if not DATASET_CSV.exists():
        raise FileNotFoundError(f"Dataset not found at {DATASET_CSV}. Run generate_dataset.py first.")

    df = pd.read_csv(DATASET_CSV)
    df.sort_values(["timestamp", "node_id"], inplace=True)
    df.reset_index(drop=True, inplace=True)

    X_raw = build_features(df)
    Y = df[TARGET_COLS].to_numpy(dtype=np.float64)

    # Strict chronological split: 80% train / 20% test (70% train, 10% val for early stopping)
    n_total = len(df)
    n_train_all = int(n_total * 0.80)
    n_train = int(n_total * 0.70)

    X_train_all_raw, Y_train_all = X_raw[:n_train_all], Y[:n_train_all]
    X_test_raw, Y_test = X_raw[n_train_all:], Y[n_train_all:]

    scaler_mean = X_train_all_raw.mean(axis=0)
    scaler_std = X_train_all_raw.std(axis=0) + 1e-8

    X_train_all = (X_train_all_raw - scaler_mean) / scaler_std
    X_train = X_train_all[:n_train]
    Y_train = Y_train_all[:n_train]
    X_val = X_train_all[n_train:]
    Y_val = Y_train_all[n_train:]
    X_test = (X_test_raw - scaler_mean) / scaler_std

    # 1. Baseline Linear Regression (Ridge)
    lin_W, lin_b = fit_ridge_linear(X_train_all, Y_train_all, alpha=2.0)
    lin_pred = predict_linear(X_test, lin_W, lin_b)
    lin_metrics = compute_metrics(Y_test, lin_pred)

    # 2. FP32 MLP (8 -> 24 -> 16 -> 6)
    mlp_params = train_mlp_adam(X_train, Y_train, X_val, Y_val)
    fp32_pred = predict_mlp_fp32(X_test, mlp_params)
    fp32_metrics = compute_metrics(Y_test, fp32_pred)

    # 3. INT8 Quantized MLP
    q_params, scales = quantize_model_int8(mlp_params)
    int8_pred = predict_mlp_int8(X_test, q_params, scales)
    int8_metrics = compute_metrics(Y_test, int8_pred)

    lin_param_count = int(lin_W.size + lin_b.size)
    mlp_param_count = sum(int(v.size) for v in mlp_params.values())

    # Build sample test series (NODE-2 Tomato, 48 consecutive hours) for charts
    test_df = df.iloc[n_train_all:].copy().reset_index(drop=True)
    node2_mask = (test_df["node_id"] == "NODE-2").to_numpy()
    sample_indices = np.where(node2_mask)[0][:48]
    sample_series = []
    for idx in sample_indices:
        row = test_df.iloc[idx]
        sample_series.append(
            {
                "timestamp": str(row["timestamp"]),
                "current_moisture": round(float(row["soil_moisture"]), 2),
                "actual_3h": round(float(Y_test[idx, 2]), 2),
                "linear_3h": round(float(lin_pred[idx, 2]), 2),
                "mlp_fp32_3h": round(float(fp32_pred[idx, 2]), 2),
                "mlp_int8_3h": round(float(int8_pred[idx, 2]), 2),
                "actual_6h": round(float(Y_test[idx, 5]), 2),
                "linear_6h": round(float(lin_pred[idx, 5]), 2),
                "mlp_int8_6h": round(float(int8_pred[idx, 5]), 2),
            }
        )

    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)

    weights_payload = {
        "architecture": [8, 24, 16, 6],
        "feature_names": FEATURE_NAMES,
        "target_horizons_hours": [1, 2, 3, 4, 5, 6],
        "scaler": {
            "mean": [round(float(x), 6) for x in scaler_mean],
            "std": [round(float(x), 6) for x in scaler_std],
        },
        "linear": {
            "W": [[round(float(v), 6) for v in row] for row in lin_W],
            "b": [round(float(v), 6) for v in lin_b],
        },
        "mlp_fp32": {
            "W1": [[round(float(v), 6) for v in row] for row in mlp_params["W1"]],
            "b1": [round(float(v), 6) for v in mlp_params["b1"]],
            "W2": [[round(float(v), 6) for v in row] for row in mlp_params["W2"]],
            "b2": [round(float(v), 6) for v in mlp_params["b2"]],
            "W3": [[round(float(v), 6) for v in row] for row in mlp_params["W3"]],
            "b3": [round(float(v), 6) for v in mlp_params["b3"]],
        },
        "mlp_int8": {
            "scales": {k: round(float(v), 8) for k, v in scales.items()},
            "W1": q_params["W1"].astype(int).tolist(),
            "b1": q_params["b1"].astype(int).tolist(),
            "W2": q_params["W2"].astype(int).tolist(),
            "b2": q_params["b2"].astype(int).tolist(),
            "W3": q_params["W3"].astype(int).tolist(),
            "b3": q_params["b3"].astype(int).tolist(),
        },
    }

    report_payload = {
        "dataset": {
            "total_rows": n_total,
            "train_rows": n_train_all,
            "test_rows": n_total - n_train_all,
            "split_method": "Chronological 80/20",
            "nodes": sorted(df["node_id"].unique().tolist()),
            "crops": sorted(df["crop"].unique().tolist()),
        },
        "target_rmse_threshold": 3.0,
        "models": [
            {
                "id": "linear",
                "name": "Ridge Linear Regression (Baseline)",
                "params": lin_param_count,
                "size_kb": round((lin_param_count * 4) / 1024.0, 2),
                "est_esp32_latency_ms": 0.4,
                **lin_metrics,
            },
            {
                "id": "mlp_fp32",
                "name": "Edge MLP 8-24-16-6 (FP32)",
                "params": mlp_param_count,
                "size_kb": round((mlp_param_count * 4) / 1024.0, 2),
                "est_esp32_latency_ms": 2.9,
                **fp32_metrics,
            },
            {
                "id": "mlp_int8",
                "name": "TinyML MLP 8-24-16-6 (INT8 Quantized)",
                "params": mlp_param_count,
                "size_kb": round((mlp_param_count + 24) / 1024.0, 2),
                "est_esp32_latency_ms": 1.8,
                **int8_metrics,
            },
        ],
        "quantization_compression_ratio": round((mlp_param_count * 4) / (mlp_param_count + 24), 2),
        "sample_predictions_node2": sample_series,
    }

    (ARTIFACTS_DIR / "model_weights.json").write_text(json.dumps(weights_payload, indent=2), encoding="utf-8")
    (ARTIFACTS_DIR / "evaluation_report.json").write_text(json.dumps(report_payload, indent=2), encoding="utf-8")
    write_c_header(scaler_mean, scaler_std, q_params, scales, int8_metrics)

    print("=== Soil Moisture Forecasting Test Evaluation ===")
    print(f"Train rows: {n_train_all} | Test rows: {n_total - n_train_all}")
    for m in report_payload["models"]:
        print(
            f"{m['name']:40s} | RMSE overall: {m['overall_rmse']:.3f}% | "
            f"+3h: {m['rmse_3h']:.3f}% | +6h: {m['rmse_6h']:.3f}% | "
            f"MAE: {m['overall_mae']:.3f}% | R2: {m['r2']:.4f} | Size: {m['size_kb']} KB"
        )
    print(f"Wrote {ARTIFACTS_DIR / 'model_weights.json'}")
    print(f"Wrote {ARTIFACTS_DIR / 'evaluation_report.json'}")
    print(f"Wrote {HEADER_PATH}")

    assert int8_metrics["rmse_3h"] < 3.0 and int8_metrics["rmse_6h"] < 3.0, (
        f"INT8 MLP RMSE exceeded 3.0% target: +3h={int8_metrics['rmse_3h']}%, +6h={int8_metrics['rmse_6h']}%"
    )
    print("PASS: INT8 Quantized MLP meets RMSE < 3.0% target for +3h and +6h horizons.")


if __name__ == "__main__":
    main()
