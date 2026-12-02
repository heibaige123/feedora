import IconAdd from '~icons/mingcute/add-line';
import IconDotCircle from '~icons/mingcute/dot-circle-line';
import IconInbox from '~icons/mingcute/inbox-line';
import IconRefresh from '~icons/mingcute/refresh-1-line';
import IconSettings from '~icons/mingcute/settings-3-line';
import IconStar from '~icons/mingcute/star-line';
import type { ReactElement } from 'react';

import { SidebarFeeds } from './SidebarFeeds';
import { SidebarTags } from './SidebarTags';
import { Hint } from '@/shared/components/Hint';
import { Button } from '@/shared/ui/button';
import { useIsDrawer } from '@/shared/hooks/useIsDrawer';
import { Separator } from '@/shared/ui/separator';
import { cn } from '@/shared/lib/utils';
import { formatCount, formatRelative } from '@/shared/lib/format';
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
  selection: Selection;
  refreshing: boolean;
  feedErrors: Record<string, string>;
  lastSyncedAt: string | null;
  onSelect: (selection: Selection) => void;
  onAdd: () => void;
  onOpenSettings: () => void;
  onRefreshAll: () => void;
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
  selection,
  refreshing,
  feedErrors,
  lastSyncedAt,
  onSelect,
  onAdd,
  onOpenSettings,
  onRefreshAll,
  onEditFeed,
  onRemove,
  onRenameGroup,
  onDeleteGroup,
  onRenameTag,
  onReorderFeeds,
  onReorderGroups,
}: SidebarProps): ReactElement {
  const { t, locale } = useI18n();
  const isDrawer = useIsDrawer();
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
        {/* Busy is not unavailable: `focusableWhenDisabled` keeps Base UI from
            setting the native attribute, so the button keeps full contrast and the
            spinning glyph stays readable. */}
        <Hint
          label={
            lastSyncedAt
              ? t('sidebar.refreshAllSynced', { when: formatRelative(lastSyncedAt, locale) })
              : t('sidebar.refreshAll')
          }
        >
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('sidebar.refreshAllLabel')}
            aria-busy={refreshing || undefined}
            disabled={refreshing || feeds.length === 0}
            focusableWhenDisabled={refreshing}
            className={cn(refreshing && 'cursor-progress')}
            onClick={onRefreshAll}
          >
            <IconRefresh aria-hidden className={cn('size-[16px]', refreshing && 'refresh-busy')} />
          </Button>
        </Hint>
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

      <div className="flex min-h-0 flex-1 flex-col px-2">
        <div className="flex items-center justify-between px-2 pb-1">
          <h2 className="text-[11px] font-medium text-muted-foreground">{t('sidebar.feeds')}</h2>
          <span className="text-[11px] text-muted-foreground tabular-nums">{feeds.length}</span>
        </div>

        {feeds.length === 0 ? (
          <p className="px-2 py-1 text-xs leading-relaxed text-muted-foreground">
            {t('sidebar.empty')}
          </p>
        ) : (
          <SidebarFeeds
            feeds={feeds}
            groups={groups}
            selection={selection}
            feedErrors={feedErrors}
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
