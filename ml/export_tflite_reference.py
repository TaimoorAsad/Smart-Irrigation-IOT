"""
Reference TensorFlow/Keras -> TensorFlow Lite for Microcontrollers (TFLM)
conversion workflow corresponding to Proposal Section 4.3.

Note:
    The active training pipeline in `ml/train_models.py` uses pure NumPy
    (so it runs in lightweight environments without TensorFlow installed) and
    exports equivalent symmetric INT8 quantized weights directly to
    `firmware/edge_controller/model_data.h`.

    When TensorFlow is installed, this script trains the identical 8-24-16-6
    architecture in Keras, runs full INT8 post-training quantization via
    `TFLiteConverter`, and writes `model.tflite` plus a C byte array via `xxd`.
"""

from __future__ import annotations

import math
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
DATASET_CSV = ROOT / "dataset" / "soil_moisture_dataset.csv"
OUT_DIR = ROOT / "ml" / "artifacts"


def load_data():
    df = pd.read_csv(DATASET_CSV).sort_values(["timestamp", "node_id"]).reset_index(drop=True)
    angle = 2.0 * math.pi * df["hour"].to_numpy(dtype=np.float32) / 24.0
    X = np.column_stack(
        [
            df["soil_moisture"].to_numpy(dtype=np.float32),
            df["soil_temp"].to_numpy(dtype=np.float32),
            df["air_temp"].to_numpy(dtype=np.float32),
            df["air_humidity"].to_numpy(dtype=np.float32),
            df["pressure"].to_numpy(dtype=np.float32),
            df["moisture_rate_1h"].to_numpy(dtype=np.float32),
            np.sin(angle),
            np.cos(angle),
        ]
    )
    Y = df[[f"target_m_{h}h" for h in range(1, 7)]].to_numpy(dtype=np.float32)
    split = int(len(df) * 0.8)
    mean, std = X[:split].mean(axis=0), X[:split].std(axis=0) + 1e-6
    return (X[:split] - mean) / std, Y[:split], (X[split:] - mean) / std, Y[split:]


def export_tflite() -> None:
    try:
        import tensorflow as tf
    except ImportError:
        print(
            "TensorFlow is not installed in this environment.\n"
            "Use `python ml/train_models.py` for the active pure-NumPy INT8 pipeline,\n"
            "or install tensorflow and re-run this script to generate a .tflite flatbuffer."
        )
        return

    X_train, Y_train, X_test, Y_test = load_data()

    model = tf.keras.Sequential(
        [
            tf.keras.layers.Input(shape=(8,)),
            tf.keras.layers.Dense(24, activation="relu"),
            tf.keras.layers.Dense(16, activation="relu"),
            tf.keras.layers.Dense(6, activation="linear"),
        ]
    )
    model.compile(optimizer=tf.keras.optimizers.Adam(1e-3), loss="mse", metrics=["mae"])
    model.fit(X_train, Y_train, validation_data=(X_test, Y_test), epochs=120, batch_size=64, verbose=0)

    def representative_dataset():
        for i in range(min(250, len(X_train))):
            yield [X_train[i : i + 1]]

    converter = tf.lite.TFLiteConverter.from_keras_model(model)
    converter.optimizations = [tf.lite.Optimize.DEFAULT]
    converter.representative_dataset = representative_dataset
    converter.target_spec.supported_ops = [tf.lite.OpsSet.TFLITE_BUILTINS_INT8]
    converter.inference_input_type = tf.int8
    converter.inference_output_type = tf.int8

    tflite_model = converter.convert()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    tflite_path = OUT_DIR / "soil_moisture_int8.tflite"
    tflite_path.write_bytes(tflite_model)
    print(f"Exported TFLite INT8 model ({len(tflite_model)} bytes) -> {tflite_path}")
    print("Next step on Linux/WSL: xxd -i ml/artifacts/soil_moisture_int8.tflite > firmware/edge_controller/model_tflite.h")


if __name__ == "__main__":
    export_tflite()
