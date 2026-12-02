import { useState } from 'react';

import { clampSidebarWidth } from '@/shared/lib/layout';
import { usePreferences } from '@/shared/stores/preferences';

export interface SidebarWidthControl {
  width: number;
  commit: (width: number) => void;
}

export function useSidebarWidth(): SidebarWidthControl {
  const preferences = usePreferences();
  const [width, setWidth] = useState(() => clampSidebarWidth(preferences.preferences.sidebarWidth));

  return {
    width,
    commit: (next) => {
      const clamped = clampSidebarWidth(next);
      setWidth(clamped);
      preferences.setSidebarWidth(clamped);
    },
  };
}
