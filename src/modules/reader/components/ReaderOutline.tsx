import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';

import { cn } from '@/shared/lib/utils';
import { useI18n } from '@/shared/i18n';
import type { ReaderSection } from '../lib/outline';

const RADIUS = 6;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function ProgressRing({ value }: { value: number }): ReactElement {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className="size-4 shrink-0 -rotate-90">
      <circle cx="8" cy="8" r={RADIUS} fill="none" strokeWidth="2" className="stroke-border" />
      <circle
        cx="8"
        cy="8"
        r={RADIUS}
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={CIRCUMFERENCE}
        strokeDashoffset={CIRCUMFERENCE * (1 - value)}
        className="stroke-primary transition-[stroke-dashoffset] duration-150 ease-out"
      />
    </svg>
  );
}

interface LabelState {
  index: number;
  top: number;
}

export interface ReaderOutlineProps {
  sections: readonly ReaderSection[];
  activeIndex: number;
  progress: number;
  onSelect: (index: number) => void;
  onWheelDelta: (delta: number) => void;
}

export function ReaderOutline({
  sections,
  activeIndex,
  progress,
  onSelect,
  onWheelDelta,
}: ReaderOutlineProps): ReactElement {
  const { t } = useI18n();
  const percent = Math.round(progress * 100);
  const rootRef = useRef<HTMLElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const wheelRef = useRef(onWheelDelta);
  const [label, setLabel] = useState<LabelState | null>(null);

  useEffect(() => {
    wheelRef.current = onWheelDelta;
  }, [onWheelDelta]);

  useEffect(() => {
    const node = rootRef.current;
    if (!node) return () => {};
    const forward = (event: WheelEvent): void => {
      const list = listRef.current;
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
      if (list) {
        const overflow = list.scrollHeight - list.clientHeight;
        const inner = overflow > 0;
        const atTop = list.scrollTop <= 0 && delta < 0;
        const atBottom = list.scrollTop >= overflow - 1 && delta > 0;
        if (inner && !atTop && !atBottom) return;
      }
      event.preventDefault();
      wheelRef.current(delta);
    };
    node.addEventListener('wheel', forward, { passive: false });
    return () => node.removeEventListener('wheel', forward);
  }, []);

  const showLabel = useCallback((index: number, row: HTMLElement) => {
    const root = rootRef.current;
    if (!root) return;
    const rowRect = row.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    setLabel({ index, top: rowRect.top + rowRect.height / 2 - rootRect.top });
  }, []);

  const hideLabel = useCallback(() => setLabel(null), []);
  const current = label ? sections[label.index] : undefined;

  return (
    <nav
      ref={rootRef}
      aria-label={t('reader.sections')}
      className="pointer-events-none absolute inset-y-3 right-1.5 z-20 flex w-12 flex-col items-end"
    >
      <div
        role="group"
        aria-label={t('reader.progress', { percent })}
        className="flex w-full shrink-0 items-center justify-end gap-1 pt-0.5 text-muted-foreground"
      >
        <ProgressRing value={progress} />
        <span aria-hidden className="text-[11px] leading-none tabular-nums">
          {percent}%
        </span>
      </div>
      <div
        ref={listRef}
        onScroll={hideLabel}
        className="pointer-events-auto mt-2 flex min-h-0 w-full scrollbar-none flex-col items-end overflow-y-auto [&::-webkit-scrollbar]:hidden"
      >
        {sections.map((section, index) => {
          const active = index === activeIndex;
          return (
            <button
              key={`${index}-${section.text}`}
              type="button"
              aria-label={section.text}
              aria-current={active ? 'true' : undefined}
              onClick={() => {
                hideLabel();
                onSelect(index);
              }}
              onPointerEnter={(event) => showLabel(index, event.currentTarget)}
              onPointerLeave={hideLabel}
              onFocus={(event) => {
                if (event.currentTarget.matches(':focus-visible')) {
                  showLabel(index, event.currentTarget);
                }
              }}
              onBlur={hideLabel}
              className="relative flex h-6 w-full shrink-0 items-center justify-end rounded-sm"
            >
              <span
                aria-hidden
                className={cn(
                  'h-[2px] rounded-full transition-colors',
                  active
                    ? 'w-4 bg-primary'
                    : 'w-2.5 bg-muted-foreground/70 hover:bg-muted-foreground',
                )}
              />
            </button>
          );
        })}
      </div>
      {current && label ? (
        <span
          aria-hidden
          style={{ top: label.top }}
          className="pointer-events-none absolute right-full mr-2 -translate-y-1/2 rounded-md border border-border bg-popover px-2 py-0.5 text-[11px] leading-4 whitespace-nowrap text-popover-foreground shadow-sm"
        >
          {current.text}
        </span>
      ) : null}
    </nav>
  );
}
