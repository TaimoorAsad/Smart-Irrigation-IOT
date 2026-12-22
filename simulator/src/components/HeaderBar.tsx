import { useRef } from 'react';
import { Activity, Award, FastForward, Pause, Play, RotateCcw, Sprout, Wrench } from 'lucide-react';
import { PressButton } from '../ui/PressButton';

export type AppTab = 'simulator' | 'evaluation' | 'spec';

const NAV: Array<{ id: AppTab; label: string; icon: typeof Activity }> = [
  { id: 'simulator', label: 'Live Simulator', icon: Activity },
  { id: 'evaluation', label: 'Results & Metrics', icon: Award },
  { id: 'spec', label: 'System Spec', icon: Wrench },
];

interface NavRailProps {
  activeTab: AppTab;
  isPlaying: boolean;
  onTabChange: (tab: AppTab) => void;
}

export function NavRail({ activeTab, isPlaying, onTabChange }: NavRailProps) {
  return (
    <nav className="rail" aria-label="Primary views">
      <div className="logo" aria-hidden>
        <Sprout size={24} color="#1c2218" strokeWidth={2.4} />
      </div>
      {NAV.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          className={`rbtn ${activeTab === id ? 'on' : ''}`}
          onClick={() => onTabChange(id)}
          aria-label={label}
          aria-current={activeTab === id ? 'page' : undefined}
        >
          <Icon size={21} />
          <span className="tip">{label}</span>
        </button>
      ))}
      <div className="sp" />
      <div className={`live ${isPlaying ? 'run' : 'off'}`} title={isPlaying ? 'Simulation running' : 'Simulation paused'} />
    </nav>
  );
}

function dayPhase(h: number): string {
  if (h < 5 || h >= 21) return 'Night';
  if (h < 8) return 'Dawn';
  if (h < 11) return 'Morning';
  if (h < 15) return 'Midday';
  if (h < 18) return 'Afternoon';
  return 'Dusk';
}

interface TopBarProps {
  hourIndex: number;
  hourOfDay: number;
  isPlaying: boolean;
  speed: 1 | 10 | 60;
  onTogglePlay: () => void;
  onSpeedChange: (speed: 1 | 10 | 60) => void;
  onStepHour: () => void;
  onReset: () => void;
}

export function TopBar({
  hourIndex,
  hourOfDay,
  isPlaying,
  speed,
  onTogglePlay,
  onSpeedChange,
  onStepHour,
  onReset,
}: TopBarProps) {
  const day = Math.floor(hourIndex / 24) + 1;
  const isNight = hourOfDay < 6 || hourOfDay >= 18;

  // Don't animate the marker backwards when the clock wraps 23 → 0
  const prev = useRef(hourOfDay);
  const wrapped = hourOfDay < prev.current;
  prev.current = hourOfDay;

  return (
    <header className="top">
      <div className="title">
        <h1>Smart Irrigation</h1>
        <p>Edge TinyML field simulator · 3 nodes · LoRa → MQTT</p>
      </div>

      <div className="clock" aria-label={`Day ${day}, ${String(hourOfDay).padStart(2, '0')}:00`}>
        <div>
          <div className="t">{String(hourOfDay).padStart(2, '0')}:00</div>
          <div className="d">
            Day {day} · {dayPhase(hourOfDay)}
          </div>
        </div>
        <div className="daybar" aria-hidden>
          <div className="track" />
          <div className="night" style={{ left: 0, width: '25%', borderRadius: '5px 0 0 5px' }} />
          <div className="night" style={{ left: '75%', right: 0, borderRadius: '0 5px 5px 0' }} />
          <div
            className={`sun ${isNight ? 'moon' : ''}`}
            style={{ left: `${(hourOfDay / 23) * 100}%`, transition: wrapped ? 'none' : undefined }}
          />
          <div className="ticks">
            <span>00</span>
            <span>06</span>
            <span>12</span>
            <span>18</span>
            <span>23</span>
          </div>
        </div>
      </div>

      <div className="sp1" />

      <div className="transport">
        <div className="seg speed" role="group" aria-label="Simulation speed">
          {([1, 10, 60] as const).map((s) => (
            <button key={s} type="button" className={speed === s ? 'on' : ''} onClick={() => onSpeedChange(s)}>
              {s}×
            </button>
          ))}
        </div>
        <PressButton onClick={onStepHour} title="Advance 1 simulated hour">
          <FastForward size={15} />
          +1h
        </PressButton>
        <PressButton onClick={onReset} holdMs={700} title="Reset simulation" aria-label="Reset simulation">
          <RotateCcw size={15} />
          Reset
        </PressButton>
        <button type="button" className="btn play" onClick={onTogglePlay} aria-pressed={isPlaying}>
          {isPlaying ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
          {isPlaying ? 'Pause' : 'Play'}
        </button>
      </div>
    </header>
  );
}
