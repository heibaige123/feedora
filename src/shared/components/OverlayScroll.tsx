import { OverlayScrollbarsComponent } from 'overlayscrollbars-react';
import type { PartialOptions } from 'overlayscrollbars';
import type { ReactElement, ReactNode } from 'react';

interface OverlayScrollProps {
  className?: string;
  contentClassName?: string;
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
  children,
}: OverlayScrollProps): ReactElement {
  return (
    <div className={className}>
      <OverlayScrollbarsComponent
        className="overlay-scroll relative h-full w-full"
        options={OPTIONS}
        defer={false}
      >
        {/* OverlayScrollbars inserts its viewport inside the host, so layout
            classes belong on this wrapper; the host only supplies size. */}
        <div className={contentClassName}>{children}</div>
      </OverlayScrollbarsComponent>
    </div>
  );
}
