import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';

import { OverlayScroll } from '@/shared/components/OverlayScroll';
import { SidebarFeedRow, type FeedRowDragProps } from './SidebarFeedRow';
import { SidebarGroupRow, type GroupRowDragProps } from './SidebarGroupRow';
import type { CategorySummary, FeedSummary } from '@/shared/api/bindings';
import type { Selection } from '@/shared/lib/selection';
import { useI18n } from '@/shared/i18n';

interface SidebarFeedsProps {
  feeds: FeedSummary[];
  groups: CategorySummary[];
  selection: Selection;
  feedErrors: Record<string, string>;
  refreshingFeeds: string[];
  onSelect: (selection: Selection) => void;
  onEdit: (feed: FeedSummary) => void;
  onRemove: (feed: FeedSummary) => void;
  onRenameGroup: (group: CategorySummary) => void;
  onDeleteGroup: (group: CategorySummary) => void;
  onReorderFeeds: (feedIds: string[]) => void;
  onReorderGroups: (groupIds: string[]) => void;
}

type DragItem =
  | { kind: 'feed'; id: string; groupId: string | null }
  | { kind: 'group'; id: string };

const UNGROUPED_ID = '__ungrouped__';

const NO_DRAG: GroupRowDragProps = {
  onDragStart: () => undefined,
  onDragEnd: () => undefined,
  onDragOver: () => undefined,
  onDrop: () => undefined,
};

export function SidebarFeeds({
  feeds,
  groups,
  selection,
  feedErrors,
  refreshingFeeds,
  onSelect,
  onEdit,
  onRemove,
  onRenameGroup,
  onDeleteGroup,
  onReorderFeeds,
  onReorderGroups,
}: SidebarFeedsProps): ReactElement {
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [drag, setDragState] = useState<DragItem | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const dragRef = useRef<DragItem | null>(null);

  const setDrag = useCallback((next: DragItem | null) => {
    dragRef.current = next;
    setDragState(next);
  }, []);

  const feedsByGroup = new Map<string, FeedSummary[]>();
  for (const feed of feeds) {
    if (feed.categoryId === null) continue;
    const bucket = feedsByGroup.get(feed.categoryId);
    if (bucket) bucket.push(feed);
    else feedsByGroup.set(feed.categoryId, [feed]);
  }
  const ungrouped = feeds.filter((feed) => feed.categoryId === null);
  const ungroupedGroup: CategorySummary = {
    id: UNGROUPED_ID,
    name: t('sidebar.ungrouped'),
    unread: ungrouped.reduce((sum, feed) => sum + feed.unread, 0),
    feedCount: ungrouped.length,
  };

  const displayOrder = (): FeedSummary[] => [
    ...groups.flatMap((group) => feedsByGroup.get(group.id) ?? []),
    ...ungrouped,
  ];

  const moveFeed = (targetId: string): void => {
    const dragged = dragRef.current;
    if (!dragged || dragged.kind !== 'feed') return;
    setDrag(null);
    setOverId(null);
    if (dragged.id === targetId) return;
    const ids = displayOrder().map((feed) => feed.id);
    const from = ids.indexOf(dragged.id);
    if (from < 0) return;
    ids.splice(from, 1);
    const to = ids.indexOf(targetId);
    ids.splice(to < 0 ? ids.length : to, 0, dragged.id);
    onReorderFeeds(ids);
  };

  const moveGroup = (targetId: string): void => {
    const dragged = dragRef.current;
    if (!dragged || dragged.kind !== 'group' || dragged.id === targetId) return;
    const ids = groups.map((group) => group.id);
    const from = ids.indexOf(dragged.id);
    ids.splice(from, 1);
    const to = ids.indexOf(targetId);
    ids.splice(to < 0 ? ids.length : to, 0, dragged.id);
    setDrag(null);
    setOverId(null);
    onReorderGroups(ids);
  };

  // The drop handlers are cached per row (so the memoized rows keep their props),
  // which means they must not close over the render's feeds/groups: the latest
  // versions live in this ref.
  const actions = useRef({ moveFeed, moveGroup });
  useEffect(() => {
    actions.current = { moveFeed, moveGroup };
  });

  const feedHandlers = useRef(new Map<string, FeedRowDragProps>());
  const groupHandlers = useRef(new Map<string, GroupRowDragProps>());

  const feedDragProps = (feed: FeedSummary): FeedRowDragProps => {
    const key = `${feed.id}|${feed.categoryId ?? ''}`;
    const cached = feedHandlers.current.get(key);
    if (cached) return cached;
    const handlers: FeedRowDragProps = {
      onDragStart: (event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', feed.id);
        setDrag({ kind: 'feed', id: feed.id, groupId: feed.categoryId });
      },
      onDragEnd: () => {
        setDrag(null);
        setOverId(null);
      },
      onDragOver: (event) => {
        const current = dragRef.current;
        if (current?.kind !== 'feed' || current.groupId !== feed.categoryId) return;
        event.preventDefault();
        setOverId(feed.id);
      },
      onDrop: (event) => {
        event.preventDefault();
        actions.current.moveFeed(feed.id);
      },
    };
    feedHandlers.current.set(key, handlers);
    return handlers;
  };

  const groupDragProps = (group: CategorySummary): GroupRowDragProps => {
    const cached = groupHandlers.current.get(group.id);
    if (cached) return cached;
    const handlers: GroupRowDragProps = {
      onDragStart: (event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', group.id);
        setDrag({ kind: 'group', id: group.id });
      },
      onDragEnd: () => {
        setDrag(null);
        setOverId(null);
      },
      onDragOver: (event) => {
        if (dragRef.current?.kind !== 'group') return;
        event.preventDefault();
        setOverId(group.id);
      },
      onDrop: (event) => {
        event.preventDefault();
        actions.current.moveGroup(group.id);
      },
    };
    groupHandlers.current.set(group.id, handlers);
    return handlers;
  };

  const selectFeed = useCallback(
    (feed: FeedSummary) => onSelect({ kind: 'feed', feedId: feed.id }),
    [onSelect],
  );
  const selectGroup = useCallback(
    (group: CategorySummary) => onSelect({ kind: 'category', categoryId: group.id }),
    [onSelect],
  );
  const selectUngrouped = useCallback(() => onSelect({ kind: 'ungrouped' }), [onSelect]);
  const toggleFold = useCallback((groupId: string) => {
    setCollapsed((current) => ({ ...current, [groupId]: current[groupId] !== true }));
  }, []);

  const renderFeed = (feed: FeedSummary): ReactElement => (
    <SidebarFeedRow
      key={feed.id}
      feed={feed}
      active={selection.kind === 'feed' && selection.feedId === feed.id}
      refreshing={refreshingFeeds.includes(feed.id)}
      error={
        feedErrors[feed.id] ??
        (feed.lastStatus === 'error'
          ? (feed.lastErrorMessage ?? t('sidebar.fetchFailed'))
          : undefined)
      }
      dragging={drag?.kind === 'feed' && drag.id === feed.id}
      dropTarget={overId === feed.id && drag?.kind === 'feed' && drag.id !== feed.id}
      dragProps={feedDragProps(feed)}
      onSelect={selectFeed}
      onEdit={onEdit}
      onRemove={onRemove}
    />
  );

  return (
    <OverlayScroll className="min-h-0 flex-1" contentClassName="px-2">
      {groups.map((group) => {
        const inGroup = feedsByGroup.get(group.id) ?? [];
        const folded = collapsed[group.id] === true;
        return (
          <section key={group.id} className="group/group">
            <SidebarGroupRow
              group={group}
              folded={folded}
              active={selection.kind === 'category' && selection.categoryId === group.id}
              dragging={drag?.kind === 'group' && drag.id === group.id}
              dropTarget={overId === group.id && drag?.kind === 'group' && drag.id !== group.id}
              dragProps={groupDragProps(group)}
              onSelect={selectGroup}
              onToggleFold={toggleFold}
              onRename={onRenameGroup}
              onRemove={onDeleteGroup}
            />

            {folded ? null : <ul className="mt-0.5 pl-3">{inGroup.map(renderFeed)}</ul>}
          </section>
        );
      })}

      {ungrouped.length > 0 ? (
        <section className="group/group">
          <SidebarGroupRow
            group={ungroupedGroup}
            ungrouped
            draggable={false}
            folded={collapsed[UNGROUPED_ID] === true}
            active={selection.kind === 'ungrouped'}
            dragging={false}
            dropTarget={false}
            dragProps={NO_DRAG}
            onSelect={selectUngrouped}
            onToggleFold={toggleFold}
          />
          {collapsed[UNGROUPED_ID] === true ? null : (
            <ul className="mt-0.5 pl-3">{ungrouped.map(renderFeed)}</ul>
          )}
        </section>
      ) : null}
    </OverlayScroll>
  );
}
