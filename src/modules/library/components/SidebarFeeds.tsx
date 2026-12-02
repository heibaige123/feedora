import { useState } from 'react';
import type { DragEvent, ReactElement } from 'react';

import { OverlayScroll } from '@/shared/components/OverlayScroll';
import { SidebarFeedRow } from './SidebarFeedRow';
import { SidebarGroupRow } from './SidebarGroupRow';
import type { CategorySummary, FeedSummary } from '@/shared/api/bindings';
import type { Selection } from '@/shared/lib/selection';
import { useI18n } from '@/shared/i18n';

interface SidebarFeedsProps {
  feeds: FeedSummary[];
  groups: CategorySummary[];
  selection: Selection;
  feedErrors: Record<string, string>;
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

const NO_DRAG = {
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
  const [drag, setDrag] = useState<DragItem | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  const ungrouped = feeds.filter((feed) => feed.categoryId === null);
  const ungroupedGroup: CategorySummary = {
    id: UNGROUPED_ID,
    name: t('sidebar.ungrouped'),
    unread: ungrouped.reduce((sum, feed) => sum + feed.unread, 0),
    feedCount: ungrouped.length,
  };
  const ungroupedFolded = collapsed[UNGROUPED_ID] === true;

  const displayOrder = (): FeedSummary[] => [
    ...groups.flatMap((group) => feeds.filter((feed) => feed.categoryId === group.id)),
    ...ungrouped,
  ];

  const moveFeed = (targetId: string): void => {
    if (!drag || drag.kind !== 'feed') return;
    if (drag.id === targetId) {
      setDrag(null);
      setOverId(null);
      return;
    }
    const ids = displayOrder().map((feed) => feed.id);
    const from = ids.indexOf(drag.id);
    if (from < 0) return;
    ids.splice(from, 1);
    const to = ids.indexOf(targetId);
    ids.splice(to < 0 ? ids.length : to, 0, drag.id);
    setDrag(null);
    setOverId(null);
    onReorderFeeds(ids);
  };

  const moveGroup = (targetId: string): void => {
    if (!drag || drag.kind !== 'group' || drag.id === targetId) return;
    const ids = groups.map((group) => group.id);
    const from = ids.indexOf(drag.id);
    ids.splice(from, 1);
    const to = ids.indexOf(targetId);
    ids.splice(to < 0 ? ids.length : to, 0, drag.id);
    setDrag(null);
    setOverId(null);
    onReorderGroups(ids);
  };

  const groupDragProps = (group: CategorySummary) => ({
    onDragStart: (event: DragEvent<HTMLDivElement>) => {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', group.id);
      setDrag({ kind: 'group', id: group.id });
    },
    onDragEnd: () => {
      setDrag(null);
      setOverId(null);
    },
    onDragOver: (event: DragEvent<HTMLDivElement>) => {
      if (drag?.kind !== 'group') return;
      event.preventDefault();
      setOverId(group.id);
    },
    onDrop: (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      moveGroup(group.id);
    },
  });

  const feedDragProps = (feed: FeedSummary) => ({
    draggable: true,
    onDragStart: (event: DragEvent<HTMLLIElement>) => {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', feed.id);
      setDrag({ kind: 'feed', id: feed.id, groupId: feed.categoryId });
    },
    onDragEnd: () => {
      setDrag(null);
      setOverId(null);
    },
    onDragOver: (event: DragEvent<HTMLLIElement>) => {
      if (drag?.kind !== 'feed' || drag.groupId !== feed.categoryId) return;
      event.preventDefault();
      setOverId(feed.id);
    },
    onDrop: (event: DragEvent<HTMLLIElement>) => {
      event.preventDefault();
      moveFeed(feed.id);
    },
  });

  const renderFeed = (feed: FeedSummary): ReactElement => (
    <SidebarFeedRow
      key={feed.id}
      feed={feed}
      active={selection.kind === 'feed' && selection.feedId === feed.id}
      error={
        feedErrors[feed.id] ??
        (feed.lastStatus === 'error'
          ? (feed.lastErrorMessage ?? t('sidebar.fetchFailed'))
          : undefined)
      }
      dragging={drag?.kind === 'feed' && drag.id === feed.id}
      dropTarget={overId === feed.id && drag?.kind === 'feed' && drag.id !== feed.id}
      dragProps={feedDragProps(feed)}
      onSelect={() => onSelect({ kind: 'feed', feedId: feed.id })}
      onEdit={() => onEdit(feed)}
      onRemove={() => onRemove(feed)}
    />
  );

  return (
    <OverlayScroll className="min-h-0 flex-1">
      {groups.map((group) => {
        const inGroup = feeds.filter((feed) => feed.categoryId === group.id);
        const folded = collapsed[group.id] === true;
        const active = selection.kind === 'category' && selection.categoryId === group.id;
        return (
          <section key={group.id} className="group/group">
            <SidebarGroupRow
              group={group}
              folded={folded}
              active={active}
              dragging={drag?.kind === 'group' && drag.id === group.id}
              dropTarget={overId === group.id && drag?.kind === 'group' && drag.id !== group.id}
              dragProps={groupDragProps(group)}
              onSelect={() => onSelect({ kind: 'category', categoryId: group.id })}
              onToggleFold={() => setCollapsed((current) => ({ ...current, [group.id]: !folded }))}
              onRename={() => onRenameGroup(group)}
              onRemove={() => onDeleteGroup(group)}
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
            folded={ungroupedFolded}
            active={selection.kind === 'ungrouped'}
            dragging={false}
            dropTarget={false}
            dragProps={NO_DRAG}
            onSelect={() => onSelect({ kind: 'ungrouped' })}
            onToggleFold={() =>
              setCollapsed((current) => ({ ...current, [UNGROUPED_ID]: !ungroupedFolded }))
            }
          />
          {ungroupedFolded ? null : <ul className="mt-0.5 pl-3">{ungrouped.map(renderFeed)}</ul>}
        </section>
      ) : null}
    </OverlayScroll>
  );
}
