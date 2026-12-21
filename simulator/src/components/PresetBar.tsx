import { SlidersHorizontal } from 'lucide-react';
import { SCENARIO_PRESETS } from '../data/presets';
import type { PresetConfig } from '../engine/types';

interface PresetBarProps {
  activePresetId: string | null;
  isCustomized: boolean;
  onSelectPreset: (preset: PresetConfig) => void;
}

export function PresetBar({ activePresetId, isCustomized, onSelectPreset }: PresetBarProps) {
  const activePreset = SCENARIO_PRESETS.find((p) => p.id === activePresetId);

  return (
    <section className="card-compact">
      <div className="preset-strip">
        <div className="preset-pills">
          <span className="preset-label">Scenario</span>
          {SCENARIO_PRESETS.map((preset) => {
            const isActive = activePresetId === preset.id && !isCustomized;
            return (
              <button
                key={preset.id}
                type="button"
                className={`preset-pill ${isActive ? 'active' : ''}`}
                onClick={() => onSelectPreset(preset)}
                title={preset.description}
              >
                <span className={`status-dot ${preset.badgeColor}`} />
                <span>{preset.name}</span>
              </button>
            );
          })}
        </div>

        {isCustomized && (
          <span className="badge amber">
            <SlidersHorizontal size={11} /> Custom inputs
          </span>
        )}
      </div>

      {activePreset && (
        <div className="preset-summary">
          <span>
            <strong style={{ color: '#12211a' }}>{activePreset.badge}:</strong> {activePreset.description}
          </span>
          <span className="mono" style={{ fontSize: 11, color: '#718379' }}>
            Target Node: {activePreset.nodeId}
          </span>
        </div>
      )}
    </section>
  );
}
