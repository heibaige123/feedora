import type { ReactElement } from 'react';

export interface ReaderProgressBarProps {
  value: number;
}

export function ReaderProgressBar({ value }: ReaderProgressBarProps): ReactElement {
  const percent = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0)) * 100;

  return (
    <div
      aria-hidden
      data-reader-progress=""
      className="pointer-events-none absolute inset-x-0 top-0 z-30 h-0.5 bg-primary/10"
    >
      <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
    </div>
  );
}
