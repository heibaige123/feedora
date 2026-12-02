import { useCallback, useMemo, useSyncExternalStore } from 'react';

import { SIDEBAR_DRAWER_MAX_WIDTH } from '@/shared/lib/layout';

const QUERY = `(max-width: ${SIDEBAR_DRAWER_MAX_WIDTH}px)`;

// A media query is external state: `useSyncExternalStore` keeps every reader on
// the same value during a concurrent render, and a resize never renders twice.
export function useIsDrawer(): boolean {
  const media = useMemo(() => window.matchMedia(QUERY), []);
  const subscribe = useCallback(
    (onChange: () => void) => {
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
    [media],
  );
  const getSnapshot = useCallback(() => media.matches, [media]);

  return useSyncExternalStore(subscribe, getSnapshot);
}
