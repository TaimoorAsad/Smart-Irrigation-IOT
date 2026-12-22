import type { CSSProperties, ReactNode } from 'react';

interface SliderProps {
  label: ReactNode;
  icon?: ReactNode;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  tone?: 'leaf' | 'water' | 'amber' | 'clay' | 'slate';
  onChange: (v: number) => void;
}

export function Slider({ label, icon, value, min, max, step, display, tone = 'leaf', onChange }: SliderProps) {
  const f = Math.min(1, Math.max(0, (value - min) / (max - min)));
  return (
    <div className="sl">
      <div className="sl-row">
        <span className="sl-label">
          {icon}
          {label}
        </span>
        <span className="sl-val">{display}</span>
      </div>
      <div className={`rng ${tone}`} style={{ '--f': f } as CSSProperties}>
        <div className="tr" />
        <div className="fl" />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={typeof label === 'string' ? label : undefined}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </div>
    </div>
  );
}
