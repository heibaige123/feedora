import { useEffect, useMemo, useState } from 'react';

import { SIDEBAR_DRAWER_MAX_WIDTH } from '@/shared/lib/layout';

export function useIsDrawer(): boolean {
  const query = useMemo(() => `(max-width: ${SIDEBAR_DRAWER_MAX_WIDTH}px)`, []);
  const [isDrawer, setIsDrawer] = useState(() => window.matchMedia(query).matches);

  useEffect(() => {
    const media = window.matchMedia(query);
    const update = (): void => setIsDrawer(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);

  return isDrawer;
}
