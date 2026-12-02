import { useState } from 'react';

import { clampSidebarWidth } from '@/shared/lib/layout';
import { usePreferences } from '@/shared/stores/preferences';

export interface SidebarWidthControl {
  width: number;
  commit: (width: number) => void;
}

export function useSidebarWidth(): SidebarWidthControl {
  const stored = usePreferences((state) => state.preferences.sidebarWidth);
  const persist = usePreferences((state) => state.setSidebarWidth);
  const [width, setWidth] = useState(() => clampSidebarWidth(stored));

  return {
    width,
    commit: (next) => {
      const clamped = clampSidebarWidth(next);
      setWidth(clamped);
      persist(clamped);
    },
  };
}
