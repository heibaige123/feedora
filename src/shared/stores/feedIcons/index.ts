import { useEffect, useState } from 'react';

import { cachedFeedIcon, loadFeedIcon } from './store';

export function useFeedIcon(feedId: string, enabled: boolean): string | null | undefined {
  const [icon, setIcon] = useState<string | null | undefined>(() => cachedFeedIcon(feedId));

  useEffect(() => {
    if (!enabled) return undefined;
    const known = cachedFeedIcon(feedId);
    if (known !== undefined) {
      setIcon(known);
      return undefined;
    }
    let alive = true;
    void loadFeedIcon(feedId).then((value) => {
      if (alive) setIcon(value);
    });
    return () => {
      alive = false;
    };
  }, [feedId, enabled]);

  return icon;
}
