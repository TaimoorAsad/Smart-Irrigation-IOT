import {
  Activity,
  Award,
  Clock,
  FastForward,
  Pause,
  Play,
  RotateCcw,
  Sprout,
  Wrench,
} from 'lucide-react';
import { formatHourLabel } from '../engine/simulation';

export type AppTab = 'simulator' | 'evaluation' | 'spec';

interface HeaderBarProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  hourIndex: number;
  hourOfDay: number;
  isPlaying: boolean;
  speed: 1 | 10 | 60;
  onTogglePlay: () => void;
  onSpeedChange: (speed: 1 | 10 | 60) => void;
  onStepHour: () => void;
  onReset: () => void;
}

export function HeaderBar({
  activeTab,
  onTabChange,
  hourIndex,
  hourOfDay,
  isPlaying,
  speed,
  onTogglePlay,
  onSpeedChange,
  onStepHour,
  onReset,
}: HeaderBarProps) {
  return (
    <header className="header-bar">
      <div className="header-inner">
        <div className="brand-block">
          <div className="brand-icon">
            <Sprout size={19} />
          </div>
          <div>
            <h1 className="brand-title">Smart Irrigation AI</h1>
            <p className="brand-subtitle">Edge TinyML IoT Simulator</p>
          </div>
        </div>

        <nav className="nav-tabs" aria-label="Primary views">
          <button
            type="button"
            className={`nav-tab ${activeTab === 'simulator' ? 'active' : ''}`}
            onClick={() => onTabChange('simulator')}
          >
            <Activity size={14} />
            Live Simulator
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'evaluation' ? 'active' : ''}`}
            onClick={() => onTabChange('evaluation')}
          >
            <Award size={14} />
            Results &amp; Metrics
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'spec' ? 'active' : ''}`}
            onClick={() => onTabChange('spec')}
          >
            <Wrench size={14} />
            System Spec
          </button>
        </nav>

        <div className="sim-controls">
          <div className="sim-clock mono">
            <Clock size={12} />
            <span>{formatHourLabel(hourIndex, hourOfDay)}</span>
          </div>

          <button
            type="button"
            className={`hdr-btn ${isPlaying ? '' : 'primary'}`}
            onClick={onTogglePlay}
          >
            {isPlaying ? <Pause size={13} /> : <Play size={13} />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <div className="speed-group" role="group" aria-label="Simulation speed">
            {([1, 10, 60] as const).map((s) => (
              <button
                key={s}
                type="button"
                className={`speed-btn ${speed === s ? 'active' : ''}`}
                onClick={() => onSpeedChange(s)}
              >
                {s}x
              </button>
            ))}
          </div>

          <button type="button" className="hdr-btn" onClick={onStepHour} title="Advance 1 simulated hour">
            <FastForward size={13} />
            <span>+1h</span>
          </button>

          <button
            type="button"
            className="hdr-btn icon-only"
            onClick={onReset}
            title="Reset simulation"
            aria-label="Reset simulation"
          >
            <RotateCcw size={13} />
          </button>
        </div>
      </div>
    </header>
  );
}
