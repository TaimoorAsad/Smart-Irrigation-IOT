import { memo, useMemo } from 'react';
import { BatteryCharging, Sun } from 'lucide-react';
import { getPdrPct } from '../engine/network';
import type { NetworkConfig, NodeState } from '../engine/types';
import { AnimatedNumber } from '../ui/AnimatedNumber';

/* ------------------------------------------------------------------
   Geometry (viewBox 640 × 420). Ground line at y=196, soil below.
   ------------------------------------------------------------------ */
const W = 640;
const GROUND = 196;
const BOTTOM = 420;
const SOIL_H = BOTTOM - GROUND;
const MOISTURE_MAX = 70; // % that maps to the full soil height

const PLANT_X = 452;
const EMITTER_X = 330;
const PROBE_X = 190;
const TOWER_X = 582;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const moistureToY = (m: number) => BOTTOM - clamp(m / MOISTURE_MAX) * SOIL_H;

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const k = clamp(t);
  const h = (x: number) => Math.round(x).toString(16).padStart(2, '0');
  return `#${h(r1 + (r2 - r1) * k)}${h(g1 + (g2 - g1) * k)}${h(b1 + (b2 - b1) * k)}`;
}

interface Tone {
  sky: string;
  far: string;
  near: string;
}
function skyTone(hour: number, overcast: boolean, hot: boolean): Tone {
  if (hour >= 20 || hour < 5) return { sky: '#26334a', far: '#31484a', near: '#27403c' };
  if (overcast) return { sky: '#c5cfc7', far: '#aab995', near: '#93a67a' };
  if (hour < 7) return { sky: '#f0c39b', far: '#cdbb8a', near: '#a9b57b' };
  if (hour >= 17) return { sky: '#eab07c', far: '#c9a873', near: '#9fa068' };
  if (hot) return { sky: '#f2cf84', far: '#dcc67a', near: '#bcc472' };
  return { sky: '#f0d89c', far: '#d9cf86', near: '#b8c777' };
}

/** Wavy surface path, one full period = 200 units so the drift loop is seamless. */
const WAVE_PATH = (() => {
  let d = 'M-200 0 q50 -7 100 0';
  for (let i = 0; i < 9; i++) d += ' t100 0';
  return `${d} V ${SOIL_H + 40} H -200 Z`;
})();

const STARS = [
  [60, 40],
  [130, 90],
  [210, 30],
  [300, 70],
  [380, 36],
  [470, 80],
  [540, 28],
  [610, 96],
  [250, 110],
];

interface FieldSceneProps {
  node: NodeState;
  network: NetworkConfig;
  hourOfDay: number;
  hourIndex: number;
}

function FieldSceneImpl({ node, network, hourOfDay, hourIndex }: FieldSceneProps) {
  const { sensors, weather, profile, lastDecision, power } = node;
  const m = sensors.soilMoisture;
  const valveOpen = lastDecision.valveOpen;
  const online = network.online;

  const rainy = weather.rainProbability >= 0.5 && weather.expectedRainMm > 0.5;
  const cloudy = weather.rainProbability >= 0.35;
  const hot = sensors.airTemp >= 35;
  const isNight = hourOfDay >= 20 || hourOfDay < 5;

  const tone = skyTone(hourOfDay, rainy, hot);

  /* ---- moisture "water level" and target band ---- */
  const wetY = moistureToY(m);
  const yMin = moistureToY(profile.targetMin);
  const yMax = moistureToY(profile.targetMax);

  /* ---- sun / moon along an arc ---- */
  const sunT = clamp((hourOfDay - 6) / 12);
  const sunX = 70 + sunT * 500;
  const sunY = 140 - Math.sin(Math.PI * sunT) * 88;
  const sunUp = hourOfDay >= 6 && hourOfDay < 19;
  const moonH = hourOfDay >= 18 ? hourOfDay - 18 : hourOfDay + 6;
  const moonT = clamp(moonH / 12);
  const moonX = 70 + moonT * 500;
  const moonY = 140 - Math.sin(Math.PI * moonT) * 80;
  const moonUp = hourOfDay >= 19 || hourOfDay < 6;

  /* ---- plant health & growth (derived — no engine changes needed) ---- */
  const range = Math.max(1, profile.targetMin - profile.wiltingPoint);
  const droop = clamp((profile.targetMin - m) / range);
  const waterlog = clamp((m - profile.targetMax) / Math.max(1, profile.fieldCapacity - profile.targetMax));
  const stress = Math.max(droop, waterlog * 0.55);
  const bandRatio = node.totalTrackedHours > 0 ? node.moistureInBandHours / node.totalTrackedHours : 1;
  const growth = clamp(hourIndex / (24 * 14));
  const cropKey = profile.crop.toLowerCase();
  const tall = cropKey.includes('corn') ? 1.16 : cropKey.includes('wheat') ? 0.92 : 1;
  const scale = (0.8 + 0.24 * growth) * (0.92 + 0.08 * bandRatio) * tall;

  const leafA = mix('#5f8f2f', '#b9a63a', stress);
  const leafB = mix('#79ad42', '#c9b84a', stress);
  const stemC = mix('#4a7a25', '#8a7a2e', stress);
  const dL = -droop * 52 - waterlog * 10;
  const dR = droop * 52 + waterlog * 10;

  const showFruit = growth > 0.18;

  /* ---- status text ---- */
  const status = useMemo(() => {
    if (node.sensorFault) return { label: 'Sensor fault', color: '#c4452d' };
    if (m < profile.targetMin) {
      return hot
        ? { label: 'Heat stress', color: '#c4452d' }
        : { label: 'Dry — below target', color: '#e2a21f' };
    }
    if (m > profile.targetMax) return { label: 'Over target', color: '#2c7da3' };
    return { label: 'In target band', color: '#5f8f2f' };
  }, [node.sensorFault, m, profile.targetMin, profile.targetMax, hot]);

  const pdr = getPdrPct(network.totalPacketsSent, network.totalPacketsDelivered);
  const trend = sensors.moistureRate1h;
  const fillPct = clamp(m / MOISTURE_MAX) * 100;
  const barColor = m < profile.targetMin ? 'var(--amber)' : m > profile.targetMax ? 'var(--water)' : 'var(--leaf)';

  const nightCloud = isNight ? '#4a566b' : '#f1efe4';

  return (
    <section className="card hero" aria-label={`Field view for ${profile.crop}, ${profile.nodeId}`}>
      <svg
        className="scene"
        viewBox={`0 0 ${W} ${BOTTOM}`}
        preserveAspectRatio="xMidYMid slice"
        role="img"
        aria-label={`${profile.crop} bed at ${m.toFixed(0)} percent soil moisture. Valve ${valveOpen ? 'open' : 'closed'}.`}
      >
        <defs>
          <pattern id="grain" width="14" height="14" patternUnits="userSpaceOnUse">
            <circle cx="3" cy="4" r="1" fill="#000" opacity=".18" />
            <circle cx="10" cy="10" r="1.2" fill="#000" opacity=".14" />
            <circle cx="12" cy="2" r=".8" fill="#fff" opacity=".12" />
          </pattern>
          <pattern id="wet" width="22" height="22" patternUnits="userSpaceOnUse">
            <path d="M6 5s2.2 2.4 2.2 4a2.2 2.2 0 0 1-4.4 0C3.8 7.4 6 5 6 5z" fill="#6bb7dc" opacity=".55" />
            <path d="M17 15s1.6 1.8 1.6 3a1.6 1.6 0 0 1-3.2 0c0-1.2 1.6-3 1.6-3z" fill="#6bb7dc" opacity=".4" />
          </pattern>
          <clipPath id="soilclip">
            <rect x="0" y={GROUND} width={W} height={SOIL_H} />
          </clipPath>
        </defs>

        {/* sky + hills (flat colours, cross-fade with time & weather) */}
        <rect className="sky" width={W} height={GROUND + 4} fill={tone.sky} />
        <g className="fade" style={{ opacity: isNight ? 1 : 0 }} fill="#f5f0e3">
          {STARS.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 1.8 : 1.2} opacity={0.8} />
          ))}
        </g>
        <path className="hill" d="M0 170 Q100 130 200 160 T400 150 T640 140 V200 H0z" fill={tone.far} />
        <path className="hill" d="M0 186 Q130 160 260 178 T500 172 T640 170 V200 H0z" fill={tone.near} />

        {/* sun */}
        <g className="sunmove" style={{ transform: `translate(${sunX}px, ${sunY}px)`, opacity: sunUp ? 1 : 0 }}>
          <circle r="58" fill="#e2a21f" opacity={hot ? 0.22 : 0.12} />
          <circle r="43" fill="#e2a21f" opacity={hot ? 0.3 : 0.2} />
          <g className="sunrays" stroke="#e8a317" strokeWidth="4" strokeLinecap="round">
            <path d="M0 -50v-9M0 50v9M-50 0h-9M50 0h9M35 -35l6 -6M-35 35l-6 6M35 35l6 6M-35 -35l-6 -6" />
          </g>
          <circle r="29" fill="#e8a317" />
        </g>
        {/* moon */}
        <g className="sunmove" style={{ transform: `translate(${moonX}px, ${moonY}px)`, opacity: moonUp ? 1 : 0 }}>
          <circle r="22" fill="#e9eaf0" />
          <circle cx="-8" cy="-4" r="4" fill="#c3c8d6" />
          <circle cx="7" cy="7" r="3" fill="#c3c8d6" />
        </g>

        {/* heat shimmer */}
        <g className="shimmer fade" style={{ opacity: hot && !isNight ? 1 : 0 }} stroke="#c7821a" strokeWidth="2" fill="none" strokeLinecap="round">
          <path d="M400 150q8-6 0-12t0-12" />
          <path d="M520 158q8-6 0-12t0-12" />
          <path d="M280 152q8-6 0-12t0-12" />
        </g>

        {/* clouds + rain */}
        <g className="fade" style={{ opacity: cloudy ? 1 : 0 }}>
          <g fill={nightCloud}>
            <ellipse cx="250" cy="62" rx="52" ry="20" />
            <ellipse cx="290" cy="50" rx="36" ry="22" />
            <ellipse cx="220" cy="54" rx="30" ry="18" />
            <ellipse cx="420" cy="86" rx="44" ry="16" />
            <ellipse cx="450" cy="76" rx="28" ry="17" />
          </g>
        </g>
        <g className="fade" style={{ opacity: rainy ? 1 : 0 }}>
          <g className="rain-streaks" stroke="#2c7da3" strokeWidth="2" strokeLinecap="round" opacity=".75">
            {Array.from({ length: 22 }).map((_, i) => (
              <path key={i} d={`M${200 + i * 14} ${70 + ((i * 37) % 60)} l-3 12`} />
            ))}
          </g>
        </g>

        {/* soil cross-section */}
        <g clipPath="url(#soilclip)">
          <rect y={GROUND} width={W} height="70" fill="#7a5436" />
          <rect y={GROUND + 70} width={W} height="70" fill="#654329" />
          <rect y={GROUND + 140} width={W} height="90" fill="#523620" />
          <rect y={GROUND} width={W} height={SOIL_H} fill="url(#grain)" />

          {/* moisture level — one translating group, so it animates on the GPU */}
          <g className="tw" style={{ transform: `translateY(${wetY}px)` }}>
            <g className="wave">
              <path d={WAVE_PATH} fill="#2a1a0e" opacity=".55" />
              <path d={WAVE_PATH} fill="url(#wet)" />
            </g>
          </g>

          {/* irrigation plume */}
          <g className="fade" style={{ opacity: valveOpen ? 1 : 0 }}>
            <path
              d={`M${EMITTER_X - 4} ${GROUND + 2} Q${EMITTER_X - 10} ${GROUND + 44} ${EMITTER_X - 40} ${GROUND + 66} Q${EMITTER_X} ${GROUND + 104} ${EMITTER_X + 40} ${GROUND + 66} Q${EMITTER_X + 10} ${GROUND + 44} ${EMITTER_X + 4} ${GROUND + 2}z`}
              fill="#2c7da3"
              opacity=".42"
            />
          </g>
        </g>

        {/* target band */}
        <g>
          <g className="tw" style={{ transform: `translateY(${yMin}px)` }}>
            <line x1="0" x2={W} y1="0" y2="0" stroke="#c6e04b" strokeWidth="1.6" strokeDasharray="6 5" />
            <text x={W - 40} y="-5" textAnchor="end" fontFamily="Geist Mono Variable, monospace" fontSize="9.5" fontWeight="600" fill="#c6e04b">
              MIN {profile.targetMin}%
            </text>
          </g>
          <g className="tw" style={{ transform: `translateY(${yMax}px)` }}>
            <line x1="0" x2={W} y1="0" y2="0" stroke="#c6e04b" strokeWidth="1.6" strokeDasharray="6 5" />
            <text x={W - 40} y="12" textAnchor="end" fontFamily="Geist Mono Variable, monospace" fontSize="9.5" fontWeight="600" fill="#c6e04b">
              MAX {profile.targetMax}%
            </text>
          </g>
        </g>

        {/* roots */}
        <g transform={`translate(${PLANT_X} 0)`} fill="none" stroke="#e8d3ad" strokeWidth="2" strokeLinecap="round" opacity=".85">
          <path d="M0 196 V250 Q0 280 -20 310 M0 232 Q25 250 36 286 M0 218 Q-28 232 -44 262 M-20 310 q-6 12 -2 24 M36 286 q4 12 -2 24" />
        </g>

        {/* drip line, valve & emitter */}
        <rect x="0" y="186" width={EMITTER_X + 8} height="7" rx="3.5" fill="#262d22" />
        <rect x={EMITTER_X - 4} y="186" width="9" height="13" rx="2" fill="#262d22" />
        <line
          className={valveOpen ? 'flow-line' : ''}
          x1="0"
          x2={EMITTER_X}
          y1="189.5"
          y2="189.5"
          stroke="#6bb7dc"
          strokeWidth="3.4"
          strokeLinecap="round"
          style={{ opacity: valveOpen ? 1 : 0, transition: 'opacity .5s' }}
        />
        <g transform="translate(70 189)">
          <rect x="-18" y="-13" width="36" height="26" rx="7" fill={valveOpen ? '#2c7da3' : '#5b6454'} stroke={valveOpen ? '#1f5f80' : '#3a4434'} strokeWidth="2" style={{ transition: 'fill .4s, stroke .4s' }} />
          <rect x="-3" y="-27" width="6" height="14" fill="#1c2218" />
          <g className="tw" style={{ transform: `rotate(${valveOpen ? 0 : 90}deg)` }}>
            <rect x="-14" y="-31" width="28" height="7" rx="3.5" fill={valveOpen ? '#c6e04b' : '#d65a43'} style={{ transition: 'fill .4s' }} />
          </g>
          <path d="M-7 0h14" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
        </g>
        {valveOpen && (
          <g fill="#2c7da3">
            <path className="drop" d={`M${EMITTER_X} ${GROUND + 10}s4 5 4 8a4 4 0 0 1-8 0c0-3 4-8 4-8z`} />
            <path className="drop d2" d={`M${EMITTER_X} ${GROUND + 10}s3 4 3 6.5a3 3 0 0 1-6 0c0-2.5 3-6.5 3-6.5z`} />
          </g>
        )}

        {/* plant */}
        <g className="plant" style={{ transform: `translate(${PLANT_X}px, ${GROUND}px) scale(${scale})` }}>
          <g className="sway" style={{ animationPlayState: stress > 0.4 ? 'paused' : 'running' }}>
            <path d="M0 0 V-96" stroke={stemC} strokeWidth="7" strokeLinecap="round" style={{ transition: 'stroke 1.4s' }} />
            <g transform="translate(0 -36)">
              <g className="leaf" style={{ transform: `rotate(${dL}deg)` }} fill={leafA}>
                <path d="M0 0 C-12 -20 -52 -22 -62 -2 C-40 10 -12 10 0 0z" />
              </g>
            </g>
            <g transform="translate(0 -52)">
              <g className="leaf" style={{ transform: `rotate(${dR}deg)` }} fill={leafA}>
                <path d="M0 0 C12 -22 52 -22 62 0 C40 10 12 10 0 0z" />
              </g>
            </g>
            <g transform="translate(0 -76)">
              <g className="leaf" style={{ transform: `rotate(${dL * 0.8}deg)` }} fill={leafB}>
                <path d="M0 0 C-10 -20 -42 -24 -52 -6 C-32 6 -10 6 0 0z" />
              </g>
            </g>
            <g transform="translate(0 -92)">
              <g className="leaf" style={{ transform: `rotate(${dR * 0.8}deg)` }} fill={leafB}>
                <path d="M0 0 C10 -20 38 -24 46 -6 C28 6 8 6 0 0z" />
              </g>
            </g>

            {/* fruit, varies per crop */}
            <g className="fade" style={{ opacity: showFruit ? 1 : 0 }}>
              {cropKey.includes('tomato') && (
                <>
                  <circle cx="-26" cy="-22" r="9" fill="#c4452d" stroke="#8f2d1a" strokeWidth="1.5" />
                  <circle cx="22" cy="-30" r="8" fill="#e2701f" />
                  <circle cx="30" cy="-17" r="6" fill="#8fb33a" />
                </>
              )}
              {cropKey.includes('wheat') && (
                <g fill="#d9a93a" stroke="#a97d1c" strokeWidth="1">
                  <ellipse cx="0" cy="-106" rx="5" ry="14" />
                  <ellipse cx="-9" cy="-98" rx="4" ry="11" transform="rotate(-18 -9 -98)" />
                  <ellipse cx="9" cy="-98" rx="4" ry="11" transform="rotate(18 9 -98)" />
                </g>
              )}
              {cropKey.includes('corn') && (
                <g>
                  <ellipse cx="18" cy="-44" rx="6" ry="14" fill="#e8c23a" stroke="#b8920f" strokeWidth="1.2" transform="rotate(14 18 -44)" />
                  <path d="M14 -34 q-6 14 -4 24 M22 -34 q6 12 4 22" stroke="#79ad42" strokeWidth="2.4" fill="none" strokeLinecap="round" />
                </g>
              )}
            </g>
          </g>
        </g>

        {/* probe with LoRa antenna */}
        <g transform={`translate(${PROBE_X} 0)`}>
          <rect x="-3.5" y={GROUND} width="7" height="140" rx="3" fill="#262d22" />
          <rect x="-9" y="164" width="18" height="34" rx="5" fill="#1c2218" />
          <circle className={node.sensorFault ? 'led-blink' : ''} cx="0" cy="174" r="4" fill={node.sensorFault ? '#e0583f' : '#c6e04b'} style={{ transition: 'fill .3s' }} />
          <g fill="none" stroke="#1c2218" strokeWidth="2" strokeLinecap="round" opacity=".55">
            <path d="M-15 168q-6 6 0 12M15 168q6 6 0 12" />
            <path d="M-22 163q-11 11 0 22M22 163q11 11 0 22" />
          </g>
          <g fill="#c6e04b">
            <rect x="-9" y="262" width="18" height="4" rx="2" />
            <rect x="-9" y="338" width="18" height="4" rx="2" />
          </g>
        </g>

        {/* edge gateway tower */}
        <g transform={`translate(${TOWER_X} 0)`}>
          <path d="M0 196 V122" stroke="#262d22" strokeWidth="5" />
          <path d="M-14 196 L0 132 L14 196" fill="none" stroke="#262d22" strokeWidth="3" />
          <rect x="-18" y="100" width="36" height="22" rx="5" fill="#1c2218" />
          <circle cx="-8" cy="111" r="2.5" fill="#c6e04b" />
          <circle cx="0" cy="111" r="2.5" fill={online ? '#c6e04b' : '#e0583f'} style={{ transition: 'fill .3s' }} />
          <circle cx="8" cy="111" r="2.5" fill={valveOpen ? '#6bb7dc' : '#3a4434'} style={{ transition: 'fill .3s' }} />
        </g>

        {/* LoRa packet travelling probe → gateway */}
        <path id="lora" d={`M${PROBE_X + 9} 168 Q${(PROBE_X + TOWER_X) / 2} 70 ${TOWER_X - 20} 108`} fill="none" stroke="#1c2218" strokeWidth="2" strokeDasharray="2 8" strokeLinecap="round" opacity=".5" />
        <circle r="5" fill="#c6e04b" stroke="#1c2218" strokeWidth="2">
          <animateMotion dur="2.6s" repeatCount="indefinite" keyPoints="0;1" keyTimes="0;1" calcMode="linear">
            <mpath href="#lora" />
          </animateMotion>
        </circle>

        {/* gateway ↔ cloud (MQTT) */}
        <g className="tw" style={{ transform: `translate(${TOWER_X + 12}px, 52px)` }}>
          <path d="M-12 6a7 7 0 0 1 1-13 9 9 0 0 1 17-2 7 7 0 0 1 2 15z" fill={online ? '#e9f0d5' : '#e7c9c0'} stroke="#1c2218" strokeWidth="2" strokeLinejoin="round" style={{ transition: 'fill .4s' }} />
          {!online && <path d="M-6 -6l12 12M6 -6l-12 12" stroke="#c4452d" strokeWidth="2.4" strokeLinecap="round" />}
        </g>
        <path d={`M${TOWER_X} 98 L${TOWER_X + 10} 62`} stroke={online ? '#5f8f2f' : '#c4452d'} strokeWidth="2.2" strokeDasharray="3 5" strokeLinecap="round" style={{ transition: 'stroke .4s' }} />

        {/* depth labels */}
        <g fontFamily="Geist Mono Variable, monospace" fontSize="9.5" fontWeight="600" fill="#f5f0e3" opacity=".8">
          <text x="44" y="214">0 cm</text>
          <text x="44" y="284">20 cm</text>
          <text x="44" y="354">40 cm</text>
          <text x="44" y="410">60 cm</text>
        </g>
      </svg>

      {/* ---------- HUD ---------- */}
      <div className="hud">
        <div className="glass tl hero-chip">
          <span className="pill" style={{ background: 'var(--ink)', color: 'var(--lime)' }}>
            LIVE · {profile.nodeId}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            {profile.crop} bed
            <span className="sdot" style={{ background: status.color }} />
            <span style={{ color: 'var(--ink-3)', fontWeight: 600 }}>{status.label}</span>
          </span>
        </div>

        <div className="glass tr hero-stat">
          <span>
            LoRa SF{network.loraSpreadingFactor} · {node.lastRssi} dBm
          </span>
          <span className="vsep" />
          <span style={{ color: pdr >= 95 ? 'var(--leaf-d)' : 'var(--amber-d)' }}>PDR {pdr}%</span>
          <span className="vsep" />
          <span style={{ color: online ? 'var(--leaf-d)' : 'var(--red)' }}>{online ? 'MQTT ●' : `OFFLINE · ${network.offlineBuffer.length}`}</span>
        </div>

        <div className="glass bl" style={{ padding: '11px 14px 12px', width: 212 }}>
          <div className="eyebrow">Soil moisture</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 6 }}>
            <span className="big">
              <AnimatedNumber value={m} decimals={1} />
              <small>%</small>
            </span>
            <span className="mono" style={{ color: trend < 0 ? 'var(--red)' : 'var(--leaf-d)', fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap' }}>
              {trend < 0 ? '▼' : '▲'} {trend >= 0 ? '+' : ''}
              {trend.toFixed(1)}/h
            </span>
          </div>
          <div className="bar" style={{ marginTop: 10 }}>
            <i style={{ width: `${fillPct}%`, background: barColor }} />
            <u style={{ left: `${(profile.targetMin / MOISTURE_MAX) * 100}%` }} />
            <u style={{ left: `${(profile.targetMax / MOISTURE_MAX) * 100}%` }} />
          </div>
          <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9.5, color: 'var(--muted)', marginTop: 5 }}>
            <span>0</span>
            <span>
              target {profile.targetMin}–{profile.targetMax}
            </span>
            <span>{MOISTURE_MAX}</span>
          </div>
        </div>

        <div className="glass br hero-stat" style={{ gap: 16 }}>
          <div>
            <div className="eyebrow">Valve</div>
            <div className="val" style={{ color: valveOpen ? 'var(--water-d)' : 'var(--ink-3)' }}>
              {valveOpen ? `● OPEN · ${lastDecision.doseLiters.toFixed(1)} L` : '○ CLOSED'}
            </div>
          </div>
          <span className="vsep" />
          <div>
            <div className="eyebrow">Battery</div>
            <div className="val" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <BatteryCharging size={13} />
              {Math.round(power.batterySoc)}%
              <Sun size={12} color="#e2a21f" />+{power.solarChargeMa.toFixed(0)} mA
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export const FieldScene = memo(FieldSceneImpl);
