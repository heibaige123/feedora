import { useState } from 'react';

import { clampListWidth, listWidthCeiling } from '@/shared/lib/layout';
import { usePreferences } from '@/shared/stores/preferences';

export interface ListWidthControl {
  width: number;
  max: number;
  commit: (width: number) => void;
}

export function useListWidth(sidebarWidth: number, viewportWidth: number): ListWidthControl {
  const stored = usePreferences((state) => state.preferences.listWidth);
  const persist = usePreferences((state) => state.setListWidth);
  const max = listWidthCeiling(viewportWidth, sidebarWidth);
  const [width, setWidth] = useState(() => clampListWidth(stored, max));

  const effective = clampListWidth(width, max);

  return {
    width: effective,
    max,
    commit: (next) => {
      const clamped = clampListWidth(next, max);
      setWidth(clamped);
      persist(clamped);
    },
  };
}
