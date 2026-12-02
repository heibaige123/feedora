import type { PanelImperativeHandle } from 'react-resizable-panels';
import { Separator } from 'react-resizable-panels';
import type { KeyboardEvent, ReactElement, RefObject } from 'react';

const STEP = 8;
const STEP_LARGE = 32;

interface ColumnSeparatorProps {
  label: string;
  panel: RefObject<PanelImperativeHandle | null>;
  min: number;
  max: number;
  resetWidth: number;
  onCommit: (width: number) => void;
  onEngage: () => void;
}

export function ColumnSeparator({
  label,
  panel,
  min,
  max,
  resetWidth,
  onCommit,
  onEngage,
}: ColumnSeparatorProps): ReactElement {
  const resize = (next: number): void => {
    const clamped = Math.round(Math.min(max, Math.max(min, next)));
    panel.current?.resize(clamped);
    onCommit(clamped);
  };

  const currentWidth = (): number => Math.round(panel.current?.getSize().inPixels ?? min);

  const onKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>): void => {
    const step = event.shiftKey ? STEP_LARGE : STEP;
    let next: number;
    switch (event.key) {
      case 'ArrowLeft':
        next = currentWidth() - step;
        break;
      case 'ArrowRight':
        next = currentWidth() + step;
        break;
      case 'Home':
        next = min;
        break;
      case 'End':
        next = max;
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    resize(next);
  };

  return (
    <Separator
      aria-label={label}
      className="relative z-10 -ml-px w-px shrink-0 bg-border transition-colors data-[separator=active]:bg-primary data-[separator=focus]:bg-primary data-[separator=hover]:bg-primary"
      disableDoubleClick
      onPointerDown={onEngage}
      onDoubleClick={() => {
        onEngage();
        resize(resetWidth);
      }}
      onKeyDownCapture={onKeyDownCapture}
    />
  );
}
