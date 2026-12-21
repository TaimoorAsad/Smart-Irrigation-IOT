import { useState } from 'react';
import { ChevronDown, ChevronUp, Terminal } from 'lucide-react';
import type { LogCategory, TelemetryLog } from '../engine/types';

interface TelemetryConsoleProps {
  logs: TelemetryLog[];
  offlineBufferCount: number;
}

export function TelemetryConsole({ logs, offlineBufferCount }: TelemetryConsoleProps) {
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState<'ALL' | LogCategory>('ALL');

  const visibleLogs = filter === 'ALL' ? logs : logs.filter((l) => l.category === filter);
  const latest = logs[0];

  return (
    <section className="card-compact">
      <button
        type="button"
        className="console-header-btn"
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <Terminal size={14} color="#0f766e" style={{ flexShrink: 0 }} />
          <span style={{ fontWeight: 700, fontSize: 12.5, whiteSpace: 'nowrap' }}>
            Telemetry Log
          </span>
          <span className="badge slate mono">{logs.length}</span>
          {offlineBufferCount > 0 && (
            <span className="badge red mono">Queued: {offlineBufferCount}/32</span>
          )}
          {!expanded && latest && (
            <span className="console-preview mono">
              {latest.timeLabel} [{latest.nodeId}] {latest.message}
            </span>
          )}
        </div>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: '#718379', flexShrink: 0 }}>
          {expanded ? 'Hide' : 'Show'}
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </span>
      </button>

      {expanded && (
        <div style={{ marginTop: 10 }}>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 8 }}>
            {(['ALL', 'LoRa', 'EDGE', 'MQTT', 'BUF'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                className={`btn ${filter === tab ? 'active' : ''}`}
                style={{ padding: '4px 9px', fontSize: 11 }}
                onClick={() => setFilter(tab)}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="log-list">
            {visibleLogs.length === 0 ? (
              <div style={{ color: '#94a3b8', padding: 6 }}>No entries for &ldquo;{filter}&rdquo;.</div>
            ) : (
              visibleLogs.map((entry) => (
                <div className="log-item" key={entry.id}>
                  <span style={{ color: '#7dd3c2', flexShrink: 0 }}>{entry.timeLabel}</span>
                  <span className={`log-tag ${entry.category}`}>{entry.category}</span>
                  <span style={{ color: '#fbbf24', flexShrink: 0 }}>[{entry.nodeId}]</span>
                  <span style={{ wordBreak: 'break-word' }}>{entry.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}
