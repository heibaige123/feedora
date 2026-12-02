import { useState } from 'react';

import { clampListWidth, listWidthCeiling } from '@/shared/lib/layout';
import { usePreferences } from '@/shared/stores/preferences';

export interface ListWidthControl {
  width: number;
  max: number;
  commit: (width: number) => void;
}

export function useListWidth(sidebarWidth: number, viewportWidth: number): ListWidthControl {
  const preferences = usePreferences();
  const max = listWidthCeiling(viewportWidth, sidebarWidth);
  const [width, setWidth] = useState(() => clampListWidth(preferences.preferences.listWidth, max));

  const effective = clampListWidth(width, max);

  return {
    width: effective,
    max,
    commit: (next) => {
      const clamped = clampListWidth(next, max);
      setWidth(clamped);
      preferences.setListWidth(clamped);
    },
  };
}
