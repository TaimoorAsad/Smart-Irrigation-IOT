import { useEffect, useRef, useState, type ButtonHTMLAttributes, type MouseEvent } from 'react';

interface PressButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** how long the button stays greyed-out after a press */
  holdMs?: number;
}

/**
 * Button with tactile feedback: it sinks on press and stays greyed for a
 * short moment afterwards so the user always knows the click registered.
 * Focus is preserved (we use aria-disabled + pointer-events, not `disabled`).
 */
export function PressButton({
  holdMs = 450,
  className = '',
  onClick,
  children,
  ...rest
}: PressButtonProps) {
  const [held, setHeld] = useState(false);
  const timer = useRef<number>();

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function handle(e: MouseEvent<HTMLButtonElement>) {
    if (held) return;
    onClick?.(e);
    setHeld(true);
    timer.current = window.setTimeout(() => setHeld(false), holdMs);
  }

  return (
    <button
      type="button"
      {...rest}
      className={`btn ${className} ${held ? 'is-held' : ''}`}
      aria-disabled={held || undefined}
      onClick={handle}
    >
      {children}
    </button>
  );
}
