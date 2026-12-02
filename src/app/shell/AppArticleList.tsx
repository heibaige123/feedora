import { memo, useCallback } from 'react';
import type { ReactElement } from 'react';

import type { Heading } from './useHeading';
import { ArticleList, type UseLibrary } from '@/modules/library';

interface AppArticleListProps {
  library: UseLibrary;
  heading: Heading;
  canToggleUnread: boolean;
  canMarkAllRead: boolean;
  onOpen: (id: string) => void;
  onAddFeed: () => void;
  onOpenSidebar: () => void;
}

// Same reason as AppSidebar: the list owns up to a hundred rows, so it only
// re-renders when the library or its own header inputs change.
export const AppArticleList = memo(function AppArticleList({
  library,
  heading,
  canToggleUnread,
  canMarkAllRead,
  onOpen,
  onAddFeed,
  onOpenSidebar,
}: AppArticleListProps): ReactElement {
  const { selection, feeds, feedErrors, unreadOnly, articles, loading, selectedId, hasMore } =
    library;
  const { refreshFeed, setUnreadOnly, markAllRead, loadMore } = library;
  const selectedFeed =
    selection.kind === 'feed' ? (feeds.find((feed) => feed.id === selection.feedId) ?? null) : null;

  const onRefreshFeed = useCallback(() => {
    if (selectedFeed) void refreshFeed(selectedFeed.id);
  }, [refreshFeed, selectedFeed]);
  const onToggleUnreadOnly = useCallback(
    () => setUnreadOnly(!unreadOnly),
    [setUnreadOnly, unreadOnly],
  );
  const onMarkAllRead = useCallback(() => void markAllRead(), [markAllRead]);
  const onLoadMore = useCallback(() => void loadMore(), [loadMore]);

  return (
    <ArticleList
      title={heading.title}
      subtitle={heading.subtitle}
      feed={selectedFeed}
      feedFailed={selectedFeed ? Boolean(feedErrors[selectedFeed.id]) : false}
      unreadOnly={unreadOnly}
      canToggleUnread={canToggleUnread}
      canMarkAllRead={canMarkAllRead}
      refreshing={library.refreshing}
      onRefreshFeed={onRefreshFeed}
      onToggleUnreadOnly={onToggleUnreadOnly}
      onMarkAllRead={onMarkAllRead}
      articles={articles}
      loading={loading}
      selectedId={selectedId}
      hasFeeds={feeds.length > 0}
      showFeedName={selection.kind !== 'feed'}
      onOpen={onOpen}
      onAddFeed={onAddFeed}
      hasMore={hasMore}
      loadingMore={library.loadingMore}
      onLoadMore={onLoadMore}
      onOpenSidebar={onOpenSidebar}
      error={library.error}
      onDismissError={library.dismissError}
    />
  );
});
