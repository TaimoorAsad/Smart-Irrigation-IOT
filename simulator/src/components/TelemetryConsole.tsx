import { memo, useEffect, useRef, useState } from 'react';
import type { LogCategory, TelemetryLog } from '../engine/types';

interface TelemetryConsoleProps {
  logs: TelemetryLog[];
  offlineBufferCount: number;
  isPlaying: boolean;
}

function TelemetryConsoleImpl({ logs, offlineBufferCount, isPlaying }: TelemetryConsoleProps) {
  const [filter, setFilter] = useState<'ALL' | LogCategory>('ALL');

  // Animate only entries that arrived after first paint (avoids a flash on mount / filter change)
  const seen = useRef<number | null>(null);
  const lastIdAtRender = seen.current;
  useEffect(() => {
    seen.current = logs.length ? Math.max(...logs.map((l) => l.id)) : 0;
  }, [logs]);

  const visible = filter === 'ALL' ? logs : logs.filter((l) => l.category === filter);

  return (
    <section className="card dark console" aria-label="Telemetry log">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div className="eyebrow">
          <span className={`live ${isPlaying ? 'run' : ''}`} style={{ width: 7, height: 7 }} />
          Telemetry · {logs.length}
        </div>
        {offlineBufferCount > 0 ? (
          <span className="badge red">Queued {offlineBufferCount}/32</span>
        ) : (
          <span className="mono" style={{ fontSize: 10, color: '#8d9a80' }}>
            buffer 0
          </span>
        )}
      </div>

      <div className="console-filters" role="group" aria-label="Filter log">
        {(['ALL', 'LoRa', 'EDGE', 'MQTT', 'BUF'] as const).map((tab) => (
          <button key={tab} type="button" className={filter === tab ? 'on' : ''} onClick={() => setFilter(tab)}>
            {tab}
          </button>
        ))}
      </div>

      <div className="log-list">
        {visible.length === 0 ? (
          <div className="empty">No entries for “{filter}”.</div>
        ) : (
          visible.map((e) => (
            <div key={e.id} className={`log ${lastIdAtRender !== null && e.id > lastIdAtRender ? 'fresh' : ''}`}>
              <time>{e.timeLabel}</time>
              <span className={`tag ${e.category}`}>{e.category}</span>
              <span className="msg">
                <span style={{ color: '#f3c85a' }}>[{e.nodeId}]</span> {e.message}
              </span>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

export const TelemetryConsole = memo(TelemetryConsoleImpl);
