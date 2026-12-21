"""
Generate a 30-day synthetic multi-node smart irrigation dataset inspired by
FAO-56 Penman-Monteith evapotranspiration physics (Allen et al., 1998).

Outputs:
    dataset/soil_moisture_dataset.csv (2,160 hourly rows across 3 crop nodes)
"""

from __future__ import annotations

import math
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
OUTPUT_CSV = ROOT / "dataset" / "soil_moisture_dataset.csv"

NODES = [
    {
        "node_id": "NODE-1",
        "crop": "Wheat",
        "kc": 0.90,
        "target_min": 32.0,
        "target_max": 48.0,
        "field_capacity": 52.0,
        "wilting_point": 14.0,
        "init_moisture": 42.0,
        "base_temp_offset": 0.0,
    },
    {
        "node_id": "NODE-2",
        "crop": "Tomato",
        "kc": 1.15,
        "target_min": 40.0,
        "target_max": 58.0,
        "field_capacity": 60.0,
        "wilting_point": 18.0,
        "init_moisture": 49.0,
        "base_temp_offset": 1.2,
    },
    {
        "node_id": "NODE-3",
        "crop": "Corn",
        "kc": 1.05,
        "target_min": 35.0,
        "target_max": 52.0,
        "field_capacity": 55.0,
        "wilting_point": 16.0,
        "init_moisture": 44.0,
        "base_temp_offset": -0.8,
    },
]

DAYS = 30
HOURS_PER_NODE = DAYS * 24  # 720 hours per node -> 2,160 rows total


def saturation_vapor_pressure(temp_c: float) -> float:
    """Tetens formula for saturation vapor pressure (kPa)."""
    return 0.6108 * math.exp((17.27 * temp_c) / (temp_c + 237.3))


def solar_irradiance_wm2(hour: int, cloud_factor: float) -> float:
    """Diurnal clear-sky irradiance curve modulated by cloud cover."""
    if 6 <= hour <= 18:
        angle = math.pi * (hour - 6) / 12.0
        clear_sky = 920.0 * math.sin(angle) ** 1.35
    else:
        clear_sky = 0.0
    return max(0.0, clear_sky * (1.0 - 0.65 * cloud_factor))


def evapotranspiration_loss(
    moisture: float,
    soil_temp: float,
    air_temp: float,
    air_humidity: float,
    pressure: float,
    solar_wm2: float,
    kc: float,
    wilting_point: float,
) -> float:
    """
    Hourly volumetric soil moisture loss (%) from ET + nonlinear soil stress.
    Matches the physics implemented in simulator/src/engine/physics.ts.
    """
    es = saturation_vapor_pressure(air_temp)
    ea = es * max(0.05, min(1.0, air_humidity / 100.0))
    vpd = max(0.0, es - ea)

    # Barometric adjustment (low pressure slightly boosts evaporation)
    pressure_factor = 1.0 + (1013.25 - pressure) * 0.004

    # Soil temperature thermal boost
    thermal_factor = 1.0 + max(0.0, soil_temp - 15.0) * 0.028

    # Radiation term (W/m2 -> normalized)
    rad_term = (solar_wm2 / 900.0) * 0.65

    # Vapor pressure deficit term (captures nonlinear heat/dryness spike)
    vpd_term = (vpd ** 1.15) * 0.42

    # Base hourly evaporation even at night
    base_et = 0.14

    # Soil moisture stress factor (drier soil holds remaining water tighter)
    avail = max(0.0, min(1.0, (moisture - wilting_point) / 38.0))
    stress = 0.28 + 0.72 * math.sqrt(avail)

    return max(0.03, (base_et + rad_term + vpd_term) * kc * pressure_factor * thermal_factor * stress)


def gravity_drainage(moisture: float, field_capacity: float) -> float:
    """Excess water above field capacity drains rapidly by gravity."""
    if moisture > field_capacity - 4.0:
        excess = moisture - (field_capacity - 4.0)
        return 0.09 * (excess ** 1.25)
    return 0.0


def step_moisture(
    moisture: float,
    soil_temp: float,
    air_temp: float,
    air_humidity: float,
    pressure: float,
    solar_wm2: float,
    kc: float,
    field_capacity: float,
    wilting_point: float,
    rain_mm: float = 0.0,
    irrigated_liters: float = 0.0,
) -> float:
    """Advance volumetric soil moisture (%) by 1 hour."""
    et = evapotranspiration_loss(
        moisture, soil_temp, air_temp, air_humidity, pressure, solar_wm2, kc, wilting_point
    )
    drain = gravity_drainage(moisture, field_capacity)
    rain_gain = rain_mm * 1.45
    # 1 liter over ~0.35 m2 root zone raises volumetric moisture ~2.1%
    irrig_gain = irrigated_liters * 2.1
    next_m = moisture - et - drain + rain_gain + irrig_gain
    return max(8.0, min(72.0, next_m))


def evolve_weather_step(
    hour: int,
    air_temp: float,
    air_humidity: float,
    pressure: float,
    soil_temp: float,
) -> tuple[float, float, float, float, float]:
    """
    Deterministic diurnal evolution used for computing counterfactual
    no-rain / no-irrigation ground-truth horizons (+1h..+6h) from local state.
    """
    next_hour = (hour + 1) % 24
    diurnal_temp = -math.cos(2.0 * math.pi * (next_hour - 2) / 24.0) - (
        -math.cos(2.0 * math.pi * (hour - 2) / 24.0)
    )
    next_air_temp = max(8.0, min(48.0, air_temp + 5.2 * diurnal_temp))
    next_air_humidity = max(12.0, min(98.0, air_humidity - 12.5 * diurnal_temp))
    next_soil_temp = soil_temp + 0.22 * (next_air_temp - soil_temp)
    # Approximate clear/partly cloudy solar from pressure anomaly
    cloud_est = max(0.0, min(0.85, (1014.0 - pressure) / 22.0))
    next_solar = solar_irradiance_wm2(next_hour, cloud_est)
    return next_air_temp, next_air_humidity, pressure, next_soil_temp, next_solar


def compute_local_targets(
    moisture: float,
    soil_temp: float,
    air_temp: float,
    air_humidity: float,
    pressure: float,
    hour: int,
    kc: float,
    field_capacity: float,
    wilting_point: float,
    rng: np.random.Generator,
) -> list[float]:
    """Compute +1h..+6h volumetric soil moisture with zero rain & zero irrigation."""
    m = moisture
    st = soil_temp
    at = air_temp
    ah = air_humidity
    p = pressure
    h = hour
    targets: list[float] = []
    for horizon in range(1, 7):
        cloud_est = max(0.0, min(0.85, (1014.0 - p) / 22.0))
        sol = solar_irradiance_wm2(h, cloud_est)
        m = step_moisture(m, st, at, ah, p, sol, kc, field_capacity, wilting_point)
        at, ah, p, st, _ = evolve_weather_step(h, at, ah, p, st)
        h = (h + 1) % 24
        # Realistic sensor + micro-climate uncertainty (~0.3% to 0.7%)
        noise_std = 0.22 + 0.08 * horizon
        targets.append(round(float(max(8.0, min(72.0, m + rng.normal(0.0, noise_std)))), 3))
    return targets


def generate_dataset() -> pd.DataFrame:
    rng = np.random.default_rng(42)
    start_time = datetime(2026, 3, 1, 0, 0, 0)
    rows: list[dict] = []

    # Shared synoptic weather regime across 30 days (heatwaves, fronts, rains)
    day_temp_anom = np.zeros(DAYS + 1)
    day_press_anom = np.zeros(DAYS + 1)
    for d in range(1, DAYS + 1):
        day_temp_anom[d] = 0.72 * day_temp_anom[d - 1] + rng.normal(0.0, 2.8)
        day_press_anom[d] = 0.70 * day_press_anom[d - 1] + rng.normal(0.0, 5.2)

    rain_schedule = np.zeros(HOURS_PER_NODE)
    t_idx = 0
    while t_idx < HOURS_PER_NODE:
        day_i = t_idx // 24
        # Higher rain probability when barometric pressure drops
        p_rain = 0.045 if day_press_anom[day_i] < -4.0 else 0.012
        if rng.random() < p_rain:
            dur = int(rng.integers(2, 6))
            intensity = float(rng.uniform(1.2, 6.5))
            for k in range(dur):
                if t_idx + k < HOURS_PER_NODE:
                    rain_schedule[t_idx + k] = round(intensity * float(rng.uniform(0.5, 1.3)), 2)
            t_idx += dur
        else:
            t_idx += 1

    for node in NODES:
        moisture = node["init_moisture"]
        prev_moisture = moisture
        soil_temp = 21.0 + node["base_temp_offset"]
        kc = node["kc"]
        fc = node["field_capacity"]
        wp = node["wilting_point"]

        for t in range(HOURS_PER_NODE):
            ts = start_time + timedelta(hours=t)
            hour = ts.hour
            day = t // 24

            # Ambient weather from synoptic + diurnal curves
            diurnal = -math.cos(2.0 * math.pi * (hour - 2) / 24.0)
            pressure = max(990.0, min(1030.0, 1013.25 + day_press_anom[day] + rng.normal(0.0, 0.8)))
            rain_mm = float(rain_schedule[t])
            cloud = max(0.0, min(0.95, (1014.0 - pressure) / 20.0 + (0.45 if rain_mm > 0 else 0.0)))
            solar = solar_irradiance_wm2(hour, cloud)

            base_temp = 25.5 + node["base_temp_offset"] + day_temp_anom[day]
            air_temp = max(10.0, min(46.0, base_temp + 6.2 * diurnal + rng.normal(0.0, 0.6)))
            air_humidity = max(
                14.0,
                min(
                    97.0,
                    58.0 - 17.0 * diurnal - 1.2 * day_temp_anom[day] + (20.0 if rain_mm > 0 else 0.0) + rng.normal(0.0, 2.0),
                ),
            )
            soil_temp = max(10.0, min(40.0, soil_temp + 0.18 * (air_temp - soil_temp) + rng.normal(0.0, 0.15)))

            moisture_rate_1h = moisture - prev_moisture

            # Simulate realistic sensor noise on recorded reading
            sensor_moisture = max(8.0, min(72.0, moisture + rng.normal(0.0, 0.25)))

            targets = compute_local_targets(
                moisture=moisture,
                soil_temp=soil_temp,
                air_temp=air_temp,
                air_humidity=air_humidity,
                pressure=pressure,
                hour=hour,
                kc=kc,
                field_capacity=fc,
                wilting_point=wp,
                rng=rng,
            )

            # Irrigation control keeps moisture cycling naturally across the target band
            irrigated_liters = 0.0
            if moisture < node["target_min"] + 2.0 and rain_mm == 0.0:
                deficit = (node["target_max"] - 3.0) - moisture
                irrigated_liters = round(max(1.5, min(7.0, deficit / 2.1)), 2)

            rows.append(
                {
                    "timestamp": ts.isoformat(),
                    "node_id": node["node_id"],
                    "crop": node["crop"],
                    "hour": hour,
                    "soil_moisture": round(sensor_moisture, 3),
                    "soil_temp": round(soil_temp, 2),
                    "air_temp": round(air_temp, 2),
                    "air_humidity": round(air_humidity, 2),
                    "pressure": round(pressure, 2),
                    "solar_irradiance": round(solar, 1),
                    "moisture_rate_1h": round(moisture_rate_1h, 3),
                    "rain_mm": round(rain_mm, 2),
                    "irrigated_liters": irrigated_liters,
                    "target_m_1h": targets[0],
                    "target_m_2h": targets[1],
                    "target_m_3h": targets[2],
                    "target_m_4h": targets[3],
                    "target_m_5h": targets[4],
                    "target_m_6h": targets[5],
                }
            )

            prev_moisture = moisture
            moisture = step_moisture(
                moisture=moisture,
                soil_temp=soil_temp,
                air_temp=air_temp,
                air_humidity=air_humidity,
                pressure=pressure,
                solar_wm2=solar,
                kc=kc,
                field_capacity=fc,
                wilting_point=wp,
                rain_mm=rain_mm,
                irrigated_liters=irrigated_liters,
            )

    df = pd.DataFrame(rows)
    df.sort_values(["timestamp", "node_id"], inplace=True)
    df.reset_index(drop=True, inplace=True)
    return df


def main() -> None:
    OUTPUT_CSV.parent.mkdir(parents=True, exist_ok=True)
    df = generate_dataset()
    df.to_csv(OUTPUT_CSV, index=False)
    print(f"Generated {len(df)} rows across {df['node_id'].nunique()} nodes -> {OUTPUT_CSV}")
    print(df[["soil_moisture", "air_temp", "air_humidity", "pressure", "target_m_3h", "target_m_6h"]].describe().round(2))


if __name__ == "__main__":
    main()
