import { OverlayScrollbarsComponent } from 'overlayscrollbars-react';
import type { OverflowBehavior, PartialOptions } from 'overlayscrollbars';
import type { ReactElement, ReactNode } from 'react';

interface OverlayScrollProps {
  className?: string;
  contentClassName?: string;
  overflowX?: OverflowBehavior;
  children: ReactNode;
}

// `os-theme-none` is `display: none !important`; use the dark theme as a shell
// and map --os-* to the project tokens in styles.css.
const OPTIONS: PartialOptions = {
  scrollbars: {
    theme: 'os-theme-dark',
    autoHide: 'leave',
    autoHideDelay: 150,
    visibility: 'auto',
  },
};

export function OverlayScroll({
  className,
  contentClassName,
  overflowX,
  children,
}: OverlayScrollProps): ReactElement {
  const options: PartialOptions = overflowX ? { ...OPTIONS, overflow: { x: overflowX } } : OPTIONS;
  return (
    <div className={className}>
      <OverlayScrollbarsComponent
        className="overlay-scroll relative size-full"
        options={options}
        defer={false}
      >
        {/* OverlayScrollbars inserts its viewport inside the host, so layout
            classes belong on this wrapper; the host only supplies size. */}
        <div className={contentClassName}>{children}</div>
      </OverlayScrollbarsComponent>
    </div>
  );
}
