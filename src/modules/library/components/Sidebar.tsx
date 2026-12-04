import IconAdd from '~icons/mingcute/add-line';
import IconDotCircle from '~icons/mingcute/dot-circle-line';
import IconInbox from '~icons/mingcute/inbox-line';
import IconSettings from '~icons/mingcute/settings-3-line';
import IconStar from '~icons/mingcute/star-line';
import type { ReactElement } from 'react';

import { SidebarFeeds } from './SidebarFeeds';
import { SidebarTags } from './SidebarTags';
import { Hint } from '@/shared/components/Hint';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { useIsDrawer } from '@/shared/hooks/useIsDrawer';
import { Separator } from '@/shared/ui/separator';
import { cn } from '@/shared/lib/utils';
import { formatCount } from '@/shared/lib/format';
import { useI18n } from '@/shared/i18n';
import type { CategorySummary, Counts, FeedSummary, TagSummary } from '@/shared/api/bindings';
import type { Selection } from '@/shared/lib/selection';

type ViewId = 'all' | 'unread' | 'starred';

const VIEW_ORDER = [
  { view: 'unread', icon: IconDotCircle },
  { view: 'all', icon: IconInbox },
  { view: 'starred', icon: IconStar },
] as const;

const ITEM = 'sidebar-row h-auto w-full justify-start gap-2 px-2 py-1.5 text-sm font-normal';
const ITEM_ACTIVE = 'bg-accent hover:bg-accent';

interface SidebarProps {
  feeds: FeedSummary[];
  groups: CategorySummary[];
  tags: TagSummary[];
  counts: Counts | null;
  loading: boolean;
  selection: Selection;
  feedErrors: Record<string, string>;
  /** Feeds a batch refresh is working on right now. */
  refreshingFeeds: string[];
  onSelect: (selection: Selection) => void;
  onAdd: () => void;
  onOpenSettings: () => void;
  onEditFeed: (feed: FeedSummary) => void;
  onRemove: (feed: FeedSummary) => void;
  onRenameGroup: (group: CategorySummary) => void;
  onDeleteGroup: (group: CategorySummary) => void;
  onRenameTag: (tag: TagSummary) => void;
  onReorderFeeds: (feedIds: string[]) => void;
  onReorderGroups: (groupIds: string[]) => void;
}

export function Sidebar({
  feeds,
  groups,
  tags,
  counts,
  loading,
  selection,
  feedErrors,
  refreshingFeeds,
  onSelect,
  onAdd,
  onOpenSettings,
  onEditFeed,
  onRemove,
  onRenameGroup,
  onDeleteGroup,
  onRenameTag,
  onReorderFeeds,
  onReorderGroups,
}: SidebarProps): ReactElement {
  const { t } = useI18n();
  const isDrawer = useIsDrawer();
  // An empty `feeds` before the first `feeds_list` lands is not an empty library:
  // showing "no feeds yet" during boot reads as a wiped library, not a launch.
  const booting = loading && feeds.length === 0;
  const isViewActive = (view: ViewId): boolean =>
    selection.kind === 'view' && selection.view === view;
  const selectedTagIds = selection.kind === 'tags' ? selection.tagIds : [];
  const toggleTag = (tagId: string): void => {
    const next = tags
      .filter((tag) => selectedTagIds.includes(tag.id) !== (tag.id === tagId))
      .map((tag) => tag.id);
    onSelect(next.length > 0 ? { kind: 'tags', tagIds: next } : { kind: 'view', view: 'all' });
  };

  return (
    <aside className="flex size-full min-h-0 flex-col bg-background">
      <a
        href="#article-list"
        className="fixed top-2 left-2 z-50 -translate-y-16 rounded-md bg-card px-3 py-1.5 text-xs ring-1 ring-border transition-transform focus:translate-y-0"
      >
        {t('app.skipToArticles')}
      </a>
      <header
        data-tauri-drag-region="deep"
        className={cn(
          'titlebar-inset touch-bar flex h-11 shrink-0 items-center justify-end gap-1',
          isDrawer ? 'pr-12' : 'pr-2',
        )}
      >
        <Hint label={t('sidebar.addFeed')}>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('sidebar.addFeed')}
            onClick={onAdd}
          >
            <IconAdd aria-hidden className="size-[16px]" />
          </Button>
        </Hint>
        <Hint label={t('sidebar.settings')}>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('sidebar.settings')}
            onClick={onOpenSettings}
          >
            <IconSettings aria-hidden className="size-[16px]" />
          </Button>
        </Hint>
      </header>

      <nav aria-label={t('sidebar.viewsLabel')} className="flex flex-col gap-0.5 px-2 pt-2">
        {VIEW_ORDER.map(({ view, icon: Icon }) => {
          const active = isViewActive(view);
          const count =
            view === 'all' ? counts?.total : view === 'unread' ? counts?.unread : counts?.starred;
          return (
            <Button
              key={view}
              type="button"
              variant="ghost"
              aria-current={active ? 'page' : undefined}
              onClick={() => onSelect({ kind: 'view', view })}
              className={cn(ITEM, active && ITEM_ACTIVE)}
            >
              <Icon aria-hidden className="size-[16px] shrink-0" />
              <span className="flex-1 truncate text-left">{t(`sidebar.view.${view}`)}</span>
              {count ? (
                <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                  {formatCount(count)}
                </span>
              ) : null}
            </Button>
          );
        })}
      </nav>

      {tags.length > 0 ? (
        <div className="flex flex-col gap-0.5 px-2">
          <SidebarTags
            tags={tags}
            selectedIds={selectedTagIds}
            onToggle={toggleTag}
            onClear={() => onSelect({ kind: 'view', view: 'all' })}
            onRename={onRenameTag}
          />
        </div>
      ) : null}

      <Separator className="mx-2 my-3 w-auto" />

      {/* Inset lives on the scroll content, not this wrapper: the scroll host has
          to span the full column so its thumb sits on the edge like the list's. */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between px-2 pb-1">
          <h2 className="text-[11px] font-medium text-muted-foreground">{t('sidebar.feeds')}</h2>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {booting ? null : feeds.length}
          </span>
        </div>

        {booting ? (
          <SidebarSkeleton label={t('sidebar.loading')} />
        ) : feeds.length === 0 ? (
          <p className="px-2 py-1 text-xs leading-relaxed text-muted-foreground">
            {t('sidebar.empty')}
          </p>
        ) : (
          <SidebarFeeds
            feeds={feeds}
            groups={groups}
            selection={selection}
            feedErrors={feedErrors}
            refreshingFeeds={refreshingFeeds}
            onSelect={onSelect}
            onEdit={onEditFeed}
            onRemove={onRemove}
            onRenameGroup={onRenameGroup}
            onDeleteGroup={onDeleteGroup}
            onReorderFeeds={onReorderFeeds}
            onReorderGroups={onReorderGroups}
          />
        )}
      </div>
    </aside>
  );
}

// Mirrors a feed row (16px mark + title) instead of stretching a single bar, so
// the boot frame keeps the sidebar's rhythm and its width tells no lies.
function SidebarSkeleton({ label }: { label: string }): ReactElement {
  const widths = ['w-[62%]', 'w-[74%]', 'w-[52%]'];

  return (
    <div aria-busy="true" aria-label={label} className="flex flex-col gap-1 px-2">
      {widths.map((width) => (
        <div key={width} className="flex items-center gap-2 py-1">
          <Skeleton className="size-4 shrink-0 rounded-full bg-border/70" />
          <Skeleton className={cn('h-3 bg-border/70', width)} />
        </div>
      ))}
    </div>
  );
}
