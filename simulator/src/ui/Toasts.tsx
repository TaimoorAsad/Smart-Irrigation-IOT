export interface ToastItem {
  id: number;
  title: string;
  detail?: string;
  tone?: 'good' | 'water' | 'warn' | 'bad';
}

export function ToastStack({ toasts }: { toasts: ToastItem[] }) {
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone ?? 'good'}`}>
          <i />
          <div>
            {t.title}
            {t.detail && <small>{t.detail}</small>}
          </div>
        </div>
      ))}
    </div>
  );
}
