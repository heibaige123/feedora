import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';

import IconToTop from '~icons/mingcute/arrow-to-up-line';

import { cn } from '@/shared/lib/utils';
import { useI18n } from '@/shared/i18n';
import type { ReaderSection } from '../lib/outline';

const RADIUS = 6;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const ROW_HEIGHT = 28;
const PANEL_PADDING = 12;
const TO_TOP_HEIGHT = 32; // the 24px row plus its 8px gap
const CLOSE_DELAY_MS = 220;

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

function indentClass(level: number): string {
  if (level >= 4) return 'pl-8';
  if (level === 3) return 'pl-5';
  return 'pl-2';
}

interface ReaderOutlineProps {
  sections: readonly ReaderSection[];
  activeIndex: number;
  progress: number;
  onSelect: (index: number) => void;
  onWheelDelta: (delta: number) => void;
  onToTop: () => void;
}

export function ReaderOutline({
  sections,
  activeIndex,
  progress,
  onSelect,
  onWheelDelta,
  onToTop,
}: ReaderOutlineProps): ReactElement {
  const { t } = useI18n();
  const percent = Math.round(progress * 100);
  const rootRef = useRef<HTMLElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const wheelRef = useRef(onWheelDelta);
  const closeTimer = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [maxRows, setMaxRows] = useState(12);

  useEffect(() => {
    wheelRef.current = onWheelDelta;
  }, [onWheelDelta]);

  useEffect(() => {
    const cancel = (): void => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    };
    return () => {
      cancel();
    };
  }, []);

  useEffect(() => {
    const measure = (): void => {
      const height = rootRef.current?.clientHeight ?? 0;
      if (height > 0)
        setMaxRows(Math.max(3, Math.floor((height - PANEL_PADDING - TO_TOP_HEIGHT) / ROW_HEIGHT)));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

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

  const keepOpen = (): void => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    setOpen(true);
  };

  const scheduleClose = (): void => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      setOpen(false);
    }, CLOSE_DELAY_MS);
  };

  const total = sections.length;
  const truncated = total > maxRows;
  const count = Math.max(1, Math.min(total, maxRows - (truncated ? 2 : 0)));
  const anchor = activeIndex >= 0 ? activeIndex : 0;
  const start =
    total > 0 ? Math.max(0, Math.min(total - count, anchor - Math.floor(count / 2))) : 0;
  const end = start + count;

  return (
    <nav
      ref={rootRef}
      aria-label={t('reader.sections')}
      className="pointer-events-none absolute inset-y-3 right-6 z-20 flex w-12 flex-col items-end max-md:hidden"
    >
      <div className="relative my-auto flex min-h-0 w-full flex-col items-end">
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
          onPointerEnter={keepOpen}
          onPointerLeave={scheduleClose}
          onFocus={keepOpen}
          onBlur={(event) => {
            const next = event.relatedTarget;
            if (!(next instanceof Node) || !event.currentTarget.contains(next)) scheduleClose();
          }}
          className="pointer-events-auto mt-2 flex min-h-0 w-full scrollbar-none flex-col items-end overflow-y-auto [&::-webkit-scrollbar]:hidden"
        >
          {sections.map((section, index) => {
            const active = index === activeIndex;
            const bar = cn(
              'rounded-full transition-colors',
              section.level <= 2 ? 'w-12' : 'w-9',
              active ? 'h-2 bg-primary' : 'h-1.5',
              !active && index < activeIndex && 'bg-muted-foreground/70 hover:bg-muted-foreground',
              !active && index >= activeIndex && 'bg-muted hover:bg-muted-foreground/70',
            );
            return (
              <button
                key={`${index}-${section.text}`}
                type="button"
                aria-label={section.text}
                aria-current={active ? 'true' : undefined}
                onClick={() => onSelect(index)}
                className="relative flex h-6 w-full shrink-0 items-center justify-end rounded-sm"
              >
                <span aria-hidden className={bar} />
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onToTop}
          aria-label={t('reader.backToTop')}
          className="pointer-events-auto mt-2 flex h-6 w-full shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <IconToTop aria-hidden className="size-[15px]" />
        </button>
        {total > 0 ? (
          <div
            data-reader-outline-panel=""
            onPointerEnter={keepOpen}
            onPointerLeave={scheduleClose}
            className={cn(
              'pointer-events-auto absolute top-1/2 right-full z-10 mr-2 w-max max-w-[calc(100vw-7rem)] -translate-y-1/2 flex-col rounded-xl border border-border bg-popover p-1.5 shadow-lg before:absolute before:inset-y-0 before:-right-2 before:w-2 before:content-[""]',
              open ? 'flex' : 'hidden',
            )}
          >
            {start > 0 ? (
              <div
                aria-hidden
                className="flex h-7 w-full items-center justify-center text-xs text-muted-foreground"
              >
                …
              </div>
            ) : null}
            {sections.slice(start, end).map((section, offset) => {
              const index = start + offset;
              const active = index === activeIndex;
              return (
                <button
                  key={`${index}-${section.text}`}
                  type="button"
                  tabIndex={-1}
                  aria-current={active ? 'true' : undefined}
                  onClick={() => onSelect(index)}
                  className={cn(
                    'flex h-7 w-full items-center gap-2 rounded-md pr-2 text-left text-xs leading-5',
                    indentClass(section.level),
                    active ? 'text-primary' : 'hover:bg-accent/70',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{section.text}</span>
                  <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">
                    H{section.level}
                  </span>
                </button>
              );
            })}
            {end < total ? (
              <div
                aria-hidden
                className="flex h-7 w-full items-center justify-center text-xs text-muted-foreground"
              >
                …
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </nav>
  );
}
