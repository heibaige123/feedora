import { memo, useCallback } from 'react';
import type { ReactElement } from 'react';

import { Sidebar } from '@/modules/library';
import type { UseLibrary } from '@/modules/library';
import type { CategorySummary, FeedSummary, TagSummary } from '@/shared/api/bindings';
import type { Selection } from '@/shared/lib/selection';

interface AppSidebarProps {
  library: UseLibrary;
  onSelect: (selection: Selection) => void;
  onAdd: () => void;
  onOpenSettings: () => void;
  onEditFeed: (feed: FeedSummary) => void;
  onRemove: (feed: FeedSummary) => void;
  onRenameGroup: (group: CategorySummary) => void;
  onDeleteGroup: (group: CategorySummary) => void;
  onRenameTag: (tag: TagSummary) => void;
}

// Memoized so shell state (dialogs, the drawer) does not re-render every feed row;
// `library` keeps its identity until something in the library actually changes.
export const AppSidebar = memo(function AppSidebar({
  library,
  onSelect,
  onAdd,
  onOpenSettings,
  onEditFeed,
  onRemove,
  onRenameGroup,
  onDeleteGroup,
  onRenameTag,
}: AppSidebarProps): ReactElement {
  const { refreshAll, reorderFeeds, reorderGroups } = library;
  const onRefreshAll = useCallback(() => void refreshAll(), [refreshAll]);
  const onReorderFeeds = useCallback((ids: string[]) => void reorderFeeds(ids), [reorderFeeds]);
  const onReorderGroups = useCallback((ids: string[]) => void reorderGroups(ids), [reorderGroups]);

  return (
    <Sidebar
      feeds={library.feeds}
      groups={library.groups}
      tags={library.tags}
      counts={library.counts}
      selection={library.selection}
      refreshing={library.refreshing}
      feedErrors={library.feedErrors}
      lastSyncedAt={library.lastSyncedAt}
      onSelect={onSelect}
      onAdd={onAdd}
      onOpenSettings={onOpenSettings}
      onRefreshAll={onRefreshAll}
      onEditFeed={onEditFeed}
      onRemove={onRemove}
      onRenameGroup={onRenameGroup}
      onDeleteGroup={onDeleteGroup}
      onRenameTag={onRenameTag}
      onReorderFeeds={onReorderFeeds}
      onReorderGroups={onReorderGroups}
    />
  );
});
