import { SCENARIO_PRESETS } from '../data/presets';
import type { PresetConfig } from '../engine/types';

interface PresetBarProps {
  activePresetId: string | null;
  isCustomized: boolean;
  onSelectPreset: (preset: PresetConfig) => void;
}

export function PresetBar({ activePresetId, isCustomized, onSelectPreset }: PresetBarProps) {
  return (
    <div className="scen" role="group" aria-label="Scenario presets">
      {SCENARIO_PRESETS.map((preset) => {
        const isActive = activePresetId === preset.id && !isCustomized;
        return (
          <button
            key={preset.id}
            type="button"
            className={`chip ${isActive ? 'on' : ''}`}
            onClick={() => onSelectPreset(preset)}
            title={preset.description}
            aria-pressed={isActive}
          >
            <span className={`dot ${preset.badgeColor}`} />
            <span className="chip-meta">
              <b>{preset.name}</b>
              <i>{activePresetId === preset.id && isCustomized ? 'Custom inputs' : preset.badge}</i>
            </span>
          </button>
        );
      })}
    </div>
  );
}
