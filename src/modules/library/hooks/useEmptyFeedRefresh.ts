import { useCallback, useRef } from 'react';

import type { Selection } from '@/shared/lib/selection';

/**
 * The refresh a feed gets when it is opened with nothing stored.
 *
 * A subscription with no rows has either never been fetched or lost its rows to the
 * cap; opening it is the one moment the reader is looking at an empty list and
 * expecting the site's content, so it is worth exactly one fetch. The set keeps a
 * feed that is genuinely empty from being fetched again on every click.
 */
export function useEmptyFeedRefresh(
  refreshFeed: (feedId: string) => Promise<void>,
): (target: Selection, stored: number, unreadOnly: boolean) => Promise<void> {
  const tried = useRef(new Set<string>());

  return useCallback(
    async (target, stored, unreadOnly) => {
      // "Unread is empty" is not "the feed is empty": the rows exist, they are read.
      if (target.kind !== 'feed' || stored > 0 || unreadOnly) return;
      if (tried.current.has(target.feedId)) return;
      tried.current.add(target.feedId);
      await refreshFeed(target.feedId);
    },
    [refreshFeed],
  );
}
