import { Tooltip as TooltipPrimitive } from '@base-ui/react/tooltip';
import type { ReactElement, ReactNode } from 'react';

import { Tooltip } from '@/shared/ui/tooltip';

interface HintProps {
  label: ReactNode;
  children: ReactElement;
}

// The toolbar's own bubble instead of `title`: WKWebView's native tooltip is a
// system-looking box that ignores the theme, and it cannot be styled or delayed.
// It reuses `.link-tip`'s surface (styles.css) so hovering an icon and hovering a
// link in the article read as the same affordance.
export function Hint({ label, children }: HintProps): ReactElement {
  return (
    <Tooltip>
      <TooltipPrimitive.Trigger delay={250} render={children} />
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Positioner
          side="bottom"
          sideOffset={6}
          collisionPadding={8}
          className="isolate z-50"
        >
          <TooltipPrimitive.Popup className="hint-tip">{label}</TooltipPrimitive.Popup>
        </TooltipPrimitive.Positioner>
      </TooltipPrimitive.Portal>
    </Tooltip>
  );
}
